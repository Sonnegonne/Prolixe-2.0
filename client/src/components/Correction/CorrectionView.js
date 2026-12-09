import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
    ChevronsRight,
    Save,
    ArrowLeft,
    CheckCircle,
    Circle,
    UserCheck,
    MessageSquare,
    ClipboardList,
    TrendingUp
} from 'lucide-react';
import { getEvaluationForGrading, saveGrades } from '../../services/EvaluationService';
import { useToast } from '../../hooks/useToast';
import { useAuth } from '../../hooks/useAuth';
import { readDraft, writeDraft, clearDraft, formatDraftDate, apiErrorMessage } from '../../utils/drafts';
import DraftBanner from './DraftBanner';
import './CorrectionView.scss';

const CommentDisplay = ({ text }) => {
    if (!text) return null;
    const parts = text.split(/(\/\*[\s\S]*?\*\/)/g).filter(Boolean);
    return (
        <div className="comment-display-container">
            {parts.map((part, index) => {
                if (part.startsWith('/*') && part.endsWith('*/')) {
                    return <pre className="comment-block" key={index}>{part.substring(2, part.length - 2)}</pre>;
                }
                return part.split('\n').map((line, lineIndex) => {
                    const key = `${index}-${lineIndex}`;
                    if (line.trim().startsWith('#')) return <div key={key}><b>{line.substring(line.indexOf('#') + 1).trim()}</b></div>;
                    if (line.trim().startsWith('//')) return <div key={key}><code>{line}</code></div>;
                    return <div key={key}>{line || '\u00A0'}</div>;
                });
            })}
        </div>
    );
};

const getScoreClass = (score, max) => {
    if (score === null || score === undefined || score === '' || max == null || max === 0) return '';
    const ratio = parseFloat(score) / parseFloat(max);
    if (ratio < 0.5) return 'score-fail';
    if (ratio < 0.7) return 'score-warning';
    return 'score-success';
};

const CorrectionView = () => {
    const { evaluationId } = useParams();
    const [evaluation, setEvaluation] = useState(null);
    const [criteria, setCriteria] = useState([]);
    const [students, setStudents] = useState([]);
    const [grades, setGrades] = useState({});
    const [selectedStudentId, setSelectedStudentId] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const { success, error: showError } = useToast();
    const { user } = useAuth();

    const [editingCommentKey, setEditingCommentKey] = useState(null);
    const [absentStudents, setAbsentStudents] = useState(new Set());

    // Élèves modifiés depuis leur dernier enregistrement : id -> n° de version.
    // On n'enregistre que ceux-là en changeant d'élève, pour ne pas inscrire un
    // 0 à un élève qu'on a seulement consulté. Le n° de version évite d'effacer
    // la marque d'une modification faite pendant qu'un envoi était en cours.
    const dirtyRef = useRef(new Map());
    // Les envois partent l'un après l'autre : un ancien état d'un élève ne peut
    // pas arriver au serveur après un plus récent.
    const saveQueueRef = useRef(Promise.resolve());
    const markDirty = useCallback((studentId) => {
        dirtyRef.current.set(studentId, (dirtyRef.current.get(studentId) || 0) + 1);
    }, []);

    // --- Brouillon local ---
    // Tout élève pas encore enregistré sur le serveur est recopié dans le navigateur
    // (localStorage) : une erreur 500, une coupure réseau ou un onglet fermé ne font
    // plus rien perdre. Le brouillon se vide élève par élève, à chaque envoi réussi.
    const [pendingDraft, setPendingDraft] = useState(null); // brouillon trouvé à l'ouverture
    const pendingDraftRef = useRef(null);
    pendingDraftRef.current = pendingDraft;
    const [saveFailure, setSaveFailure] = useState(''); // dernier échec, tant qu'il reste du non-enregistré
    const [retryToken, setRetryToken] = useState(0);
    const gradesRef = useRef({});
    const absentRef = useRef(new Set());
    gradesRef.current = grades;
    absentRef.current = absentStudents;

    // Rien n'est écrit (ni effacé) avant que le brouillon existant ait été relu.
    const draftLoadedRef = useRef(false);

    const persistDraft = useCallback(() => {
        if (!evaluationId || !draftLoadedRef.current) return;
        // Un brouillon trouvé à l'ouverture et pas encore repris n'est jamais écrasé :
        // les nouvelles modifications s'y ajoutent.
        const older = pendingDraftRef.current?.students || {};
        if (dirtyRef.current.size === 0 && Object.keys(older).length === 0) {
            clearDraft(user?.id, 'correction', evaluationId);
            return;
        }
        const g = gradesRef.current;
        const draftStudents = { ...older };
        dirtyRef.current.forEach((_, studentId) => {
            const criteriaGrades = {};
            Object.entries(g).forEach(([key, value]) => {
                const [sid, cid] = key.split('-');
                if (sid === String(studentId) && cid) criteriaGrades[cid] = value;
            });
            draftStudents[studentId] = {
                absent: absentRef.current.has(studentId),
                globalComment: g[`global-${studentId}`]?.comment ?? '',
                criteria: criteriaGrades,
            };
        });
        writeDraft(user?.id, 'correction', evaluationId, { students: draftStudents });
    }, [evaluationId, user]);

    const fetchData = useCallback(async () => {
        if (!evaluationId) return;
        try {
            setIsLoading(true);
            const response = await getEvaluationForGrading(evaluationId);
            const { evaluation, criteria, students, grades: globalGrades, criteriaGrades } = response.data.data;

            setEvaluation(evaluation);
            setCriteria(criteria);
            setStudents(students);

            if (students.length > 0) setSelectedStudentId(students[0].id);

            const gradesObject = {};
            criteriaGrades.forEach(cg => {
                gradesObject[`${cg.student_id}-${cg.criterion_id}`] = {
                    score: cg.score_obtained,
                    comment: cg.comment || '',
                };
            });

            globalGrades.forEach(g => {
                gradesObject[`global-${g.student_id}`] = { comment: g.comment || '' };
            });

            const absentSet = new Set(globalGrades.filter(g => g.is_absent).map(g => g.student_id));
            setGrades(gradesObject);
            setAbsentStudents(absentSet);

            const draft = readDraft(user?.id, 'correction', evaluationId);
            const known = new Set(students.map(s => String(s.id)));
            const draftIds = Object.keys(draft?.students || {}).filter(id => known.has(id));
            const found = draftIds.length > 0 ? { ...draft, studentIds: draftIds } : null;
            pendingDraftRef.current = found;
            draftLoadedRef.current = true;
            setPendingDraft(found);
        } catch (err) {
            showError('Impossible de charger la grille de correction.');
        } finally {
            setIsLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [evaluationId, showError]);

    useEffect(() => { fetchData(); }, [fetchData]);

    // Chaque modification d'un élève non enregistré met le brouillon à jour.
    useEffect(() => { persistDraft(); }, [grades, absentStudents, persistDraft]);

    const groupedCriteria = useMemo(() => {
        const groups = {};
        criteria.forEach(c => {
            const section = c.section_name || 'Général';
            if (!groups[section]) groups[section] = [];
            groups[section].push(c);
        });
        return groups;
    }, [criteria]);

    const studentTotals = useMemo(() => {
        const totals = {};
        students.forEach(student => {
            if (absentStudents.has(student.id)) {
                totals[student.id] = null;
            } else {
                let sum = 0;
                criteria.forEach(c => {
                    const g = grades[`${student.id}-${c.id}`];
                    if (g?.score !== null && g?.score !== undefined && g.score !== '') {
                        const val = parseFloat(g.score);
                        if (!isNaN(val)) sum += val;
                    }
                });
                totals[student.id] = sum;
            }
        });
        return totals;
    }, [students, criteria, grades, absentStudents]);

    // Détermine quels élèves ont déjà été corrigés
    const correctedStudentIds = useMemo(() => {
        const corrected = new Set();
        students.forEach(student => {
            if (absentStudents.has(student.id)) {
                corrected.add(student.id);
            } else {
                const hasAnyGrade = criteria.some(c => {
                    const g = grades[`${student.id}-${c.id}`];
                    return g?.score !== null && g?.score !== undefined && g.score !== '';
                });
                if (hasAnyGrade) corrected.add(student.id);
            }
        });
        return corrected;
    }, [students, absentStudents, criteria, grades]);

    const prepareStudentPayload = useCallback((studentId) => {
        const isAbsent = absentStudents.has(studentId);
        const totalScore = studentTotals[studentId] || 0;

        const criteriaScores = criteria.map(criterion => {
            const gradeInfo = grades[`${studentId}-${criterion.id}`] || { score: null, comment: '' };
            // Un critère non rempli vaut null : parseFloat renverrait NaN, que MySQL
            // refuse (l'INSERT échouait et TOUTE la sauvegarde de l'élève était annulée).
            const parsedScore = parseFloat(gradeInfo.score);
            return {
                criterion_id: criterion.id,
                score: isAbsent || !Number.isFinite(parsedScore) ? null : parsedScore,
                comment: isAbsent ? null : (gradeInfo.comment || null)
            };
        });

        return {
            student_id: studentId,
            total_score: Number.isFinite(totalScore) ? totalScore : 0,
            is_absent: isAbsent,
            comment: isAbsent ? null : (grades[`global-${studentId}`]?.comment || null),
            criteria_scores: criteriaScores
        };
    }, [absentStudents, criteria, grades, studentTotals]);

    // Enregistre tous les élèves modifiés (celui qu'on quitte, plus ceux dont un
    // envoi précédent a échoué). L'état est photographié maintenant ; l'envoi,
    // lui, attend son tour dans la file. Renvoie true si tout est enregistré.
    const savePending = useCallback(() => {
        const pending = [...dirtyRef.current.entries()];
        if (pending.length === 0) return saveQueueRef.current.then(() => true);
        const payload = pending.map(([studentId]) => prepareStudentPayload(studentId));

        const run = async () => {
            setIsSaving(true);
            try {
                await saveGrades(evaluationId, payload, { is_corrected: true, is_completed: true });
                pending.forEach(([studentId, version]) => {
                    if (dirtyRef.current.get(studentId) === version) dirtyRef.current.delete(studentId);
                });
                persistDraft();
                if (dirtyRef.current.size === 0) setSaveFailure('');
                return true;
            } catch (err) {
                const names = pending
                    .map(([id]) => students.find(s => s.id === id))
                    .filter(Boolean)
                    .map(s => `${s.firstname} ${s.lastname}`)
                    .join(', ');
                persistDraft();
                const reason = apiErrorMessage(err, "Échec de l'enregistrement");
                setSaveFailure(`${names} : ${reason}`);
                showError(`Non enregistré (${names}) — gardé en brouillon sur cet ordinateur. ${reason}`, 10000);
                return false;
            } finally {
                setIsSaving(false);
            }
        };
        const next = saveQueueRef.current.then(run);
        saveQueueRef.current = next.catch(() => false);
        return next;
    }, [prepareStudentPayload, evaluationId, students, showError, persistDraft]);

    // Tout changement d'élève (Suivant, menu déroulant, liste de la classe)
    // enregistre l'élève qu'on quitte, sans attendre la réponse du serveur.
    const selectStudent = (studentId) => {
        if (!studentId || studentId === selectedStudentId) return;
        setEditingCommentKey(null);
        setSelectedStudentId(studentId);
        savePending();
    };

    const handleSaveCurrentAndNext = async () => {
        if (!selectedStudentId) return;
        const currentIndex = students.findIndex(s => s.id === selectedStudentId);
        if (currentIndex < students.length - 1) {
            selectStudent(students[currentIndex + 1].id);
            window.scrollTo({ top: 0, behavior: 'smooth' });
        } else if (await savePending()) {
            success('Dernier élève enregistré !');
        }
    };

    // En quittant l'écran (Retour, menu…), on envoie ce qui n'est pas enregistré ;
    // en fermant l'onglet, le navigateur demande confirmation.
    const savePendingRef = useRef(savePending);
    savePendingRef.current = savePending;
    useEffect(() => {
        const dirty = dirtyRef.current;
        const warn = (e) => {
            if (dirty.size === 0) return;
            e.preventDefault();
            e.returnValue = '';
        };
        window.addEventListener('beforeunload', warn);
        return () => {
            window.removeEventListener('beforeunload', warn);
            if (dirty.size > 0) savePendingRef.current();
        };
    }, []);

    const handleSaveAll = async () => {
        const versions = new Map(dirtyRef.current);
        try {
            await saveGrades(evaluationId, students.map(s => prepareStudentPayload(s.id)), { is_corrected: true, is_completed: true });
            versions.forEach((version, studentId) => {
                if (dirtyRef.current.get(studentId) === version) dirtyRef.current.delete(studentId);
            });
            persistDraft();
            if (dirtyRef.current.size === 0) setSaveFailure('');
            success('Classe sauvegardée');
        } catch (err) {
            persistDraft();
            const reason = apiErrorMessage(err, 'Erreur lors de la sauvegarde de la classe');
            setSaveFailure(reason);
            showError(`Classe non enregistrée — les modifications restent en brouillon sur cet ordinateur. ${reason}`, 10000);
        }
    };

    // Reprendre le brouillon trouvé à l'ouverture : on le replace dans la grille,
    // les élèves concernés redeviennent « à enregistrer », puis on réessaie.
    const restoreDraft = () => {
        if (!pendingDraft) return;
        const criterionIds = new Set(criteria.map(c => String(c.id)));
        const nextGrades = { ...grades };
        const nextAbsent = new Set(absentStudents);
        pendingDraft.studentIds.forEach(idText => {
            const studentId = Number(idText);
            if (dirtyRef.current.has(studentId)) return; // modifié depuis : la saisie récente l'emporte
            const d = pendingDraft.students[idText];
            if (d.absent) nextAbsent.add(studentId); else nextAbsent.delete(studentId);
            nextGrades[`global-${studentId}`] = { comment: d.globalComment || '' };
            Object.entries(d.criteria || {}).forEach(([cid, value]) => {
                if (criterionIds.has(cid)) nextGrades[`${studentId}-${cid}`] = { score: value?.score ?? null, comment: value?.comment || '' };
            });
            markDirty(studentId);
        });
        setGrades(nextGrades);
        setAbsentStudents(nextAbsent);
        setPendingDraft(null);
        setRetryToken(t => t + 1);
    };

    const discardDraft = () => {
        clearDraft(user?.id, 'correction', evaluationId);
        pendingDraftRef.current = null;
        setPendingDraft(null);
        persistDraft(); // garde ce qui a été saisi depuis l'ouverture et pas encore enregistré
    };

    // Après une reprise, l'envoi part une fois la grille remise à jour.
    useEffect(() => {
        if (retryToken === 0) return;
        savePendingRef.current().then(ok => { if (ok) success('Brouillon enregistré !'); });
    }, [retryToken, success]);

    const retryNow = async () => {
        if (dirtyRef.current.size === 0) return handleSaveAll(); // l'échec venait de « Sauvegarder tout »
        if (await savePending()) success('Enregistré !');
    };

    const handleGradeChange = (studentId, criterionId, value, maxPoints) => {
        const key = `${studentId}-${criterionId}`;
        let newScore = value === '' ? null : parseFloat(value);
        const limit = parseFloat(maxPoints);

        if (newScore !== null && !isNaN(newScore)) {
            if (limit > 0) {
                newScore = Math.max(0, Math.min(newScore, limit));
            }
        }

        markDirty(studentId);
        setGrades(prev => ({
            ...prev,
            [key]: { ...(prev[key] || { comment: '' }), score: newScore }
        }));

        if (newScore !== null) {
            setAbsentStudents(prev => {
                const next = new Set(prev);
                next.delete(studentId);
                return next;
            });
        }
    };

    if (isLoading) return <div className="loading-fullscreen">Chargement...</div>;
    if (!evaluation) return <div>Évaluation introuvable.</div>;

    const isSelectedStudentAbsent = absentStudents.has(selectedStudentId);
    const isLastStudent = students.findIndex(s => s.id === selectedStudentId) === students.length - 1;

    return (
        <div className="correction-view-focused">
            <div className="correction-header">
                <div className="header-title">
                    <Link to="/correction" className="back-link"><ArrowLeft size={18}/> Retour</Link>
                    <h1>{evaluation.title}</h1>
                    <p>{evaluation.class_name} — {new Date(evaluation.evaluation_date).toLocaleDateString()}</p>
                </div>
                <button
                    onClick={handleSaveAll}
                    className="btn-secondary"
                >
                    <Save size={18} /> Sauvegarder tout
                </button>
            </div>

            {pendingDraft && (
                <DraftBanner
                    title={`Brouillon non enregistré : ${pendingDraft.studentIds.length} élève${pendingDraft.studentIds.length > 1 ? 's' : ''}`}
                    actions={[
                        { label: 'Reprendre et enregistrer', primary: true, onClick: restoreDraft },
                        { label: 'Supprimer le brouillon', onClick: discardDraft },
                    ]}
                >
                    {`${pendingDraft.studentIds
                        .map(id => students.find(s => String(s.id) === id))
                        .filter(Boolean)
                        .map(s => `${s.firstname} ${s.lastname}`)
                        .join(', ')} — gardé sur cet ordinateur le ${formatDraftDate(pendingDraft.savedAt)}. Les notes affichées en dessous sont celles du serveur tant que vous ne reprenez pas le brouillon.`}
                </DraftBanner>
            )}

            {saveFailure && (
                <DraftBanner
                    tone="error"
                    title="Pas encore enregistré sur le serveur"
                    actions={[{ label: isSaving ? 'Envoi…' : 'Réessayer maintenant', primary: true, onClick: retryNow, disabled: isSaving }]}
                >
                    {`${saveFailure}. Rien n'est perdu : c'est gardé en brouillon sur cet ordinateur, même si vous fermez la page.`}
                </DraftBanner>
            )}

            <div className="correction-layout">
                <div className="student-correction-panel">
                    <div className="student-selector-bar">
                        <div className="select-wrapper">
                            <UserCheck size={18} />
                            <select
                                value={selectedStudentId || ''}
                                onChange={(e) => selectStudent(Number(e.target.value))}
                            >
                                {students.map(s => (
                                    <option key={s.id} value={s.id}>
                                        {correctedStudentIds.has(s.id) ? '✓ ' : ''}{s.lastname} {s.firstname}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <label className="absent-checkbox">
                            <input
                                type="checkbox"
                                checked={isSelectedStudentAbsent}
                                onChange={(e) => {
                                    const next = new Set(absentStudents);
                                    if (e.target.checked) next.add(selectedStudentId);
                                    else next.delete(selectedStudentId);
                                    markDirty(selectedStudentId);
                                    setAbsentStudents(next);
                                }}
                            /> <span>Absent</span>
                        </label>
                    </div>

                    <div className={`global-student-comment ${isSelectedStudentAbsent ? 'disabled' : ''}`}>
                        <div className="section-title">
                            <MessageSquare size={16} />
                            <h4>Commentaire général</h4>
                        </div>
                        {editingCommentKey === `global-${selectedStudentId}` ? (
                            <textarea
                                className="comment-textarea global-textarea"
                                autoFocus
                                value={grades[`global-${selectedStudentId}`]?.comment || ''}
                                onBlur={() => setEditingCommentKey(null)}
                                onChange={(e) => {
                                    markDirty(selectedStudentId);
                                    setGrades(prev => ({
                                        ...prev,
                                        [`global-${selectedStudentId}`]: { comment: e.target.value }
                                    }));
                                }}
                                disabled={isSelectedStudentAbsent}
                            />
                        ) : (
                            <div
                                className="comment-display-wrapper global-preview"
                                onClick={() => !isSelectedStudentAbsent && setEditingCommentKey(`global-${selectedStudentId}`)}
                            >
                                {grades[`global-${selectedStudentId}`]?.comment ? (
                                    <CommentDisplay text={grades[`global-${selectedStudentId}`].comment} />
                                ) : (
                                    <span className="placeholder">+ Ajouter un bilan pour cet élève...</span>
                                )}
                            </div>
                        )}
                    </div>

                    <div className="criteria-list">
                        <div className="section-title">
                            <ClipboardList size={16} />
                            <h4>Critères d'évaluation</h4>
                        </div>

                        {Object.entries(groupedCriteria).map(([section, sectionCriteria]) => (
                            <div key={section} className="criteria-section">
                                <h4 className="section-divider">{section}</h4>

                                {sectionCriteria.map(criterion => {
                                    const key = `${selectedStudentId}-${criterion.id}`;
                                    const gradeInfo = grades[key] || { score: '', comment: '' };
                                    const isEditing = editingCommentKey === key;
                                    const isBonus = parseFloat(criterion.max_points) === 0;
                                    const scoreClass = isSelectedStudentAbsent ? '' : getScoreClass(gradeInfo.score, criterion.max_points);

                                    return (
                                        <div className={`criterion-row ${isSelectedStudentAbsent ? 'disabled' : ''} ${isBonus ? 'is-bonus' : ''}`} key={criterion.id}>
                                            <div className="criterion-main">
                                                <div className="criterion-label-zone">
                                                    <span className="criterion-name">{criterion.name}</span>
                                                    {isBonus && <span className="bonus-pill"><TrendingUp size={10}/> Bonus/Malus</span>}
                                                </div>
                                                <div className={`grade-input-group ${scoreClass}`}>
                                                    <input
                                                        type="number"
                                                        step="0.5"
                                                        placeholder={isBonus ? "+/-" : "0"}
                                                        value={isSelectedStudentAbsent ? '' : gradeInfo.score ?? ''}
                                                        disabled={isSelectedStudentAbsent}
                                                        onChange={(e) => handleGradeChange(selectedStudentId, criterion.id, e.target.value, criterion.max_points)}
                                                    />
                                                    <span className="max-points">
                                                        {isBonus ? 'pts' : `/ ${criterion.max_points}`}
                                                    </span>
                                                </div>
                                            </div>

                                            <div className="criterion-comment">
                                                {isEditing ? (
                                                    <textarea
                                                        autoFocus
                                                        value={gradeInfo.comment}
                                                        onBlur={() => setEditingCommentKey(null)}
                                                        onChange={(e) => {
                                                            markDirty(selectedStudentId);
                                                            setGrades(prev => ({
                                                                ...prev, [key]: { ...prev[key], comment: e.target.value }
                                                            }));
                                                        }}
                                                    />
                                                ) : (
                                                    <div className="comment-preview" onClick={() => !isSelectedStudentAbsent && setEditingCommentKey(key)}>
                                                        {gradeInfo.comment ? <CommentDisplay text={gradeInfo.comment} /> : <span>+ Commentaire critère</span>}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ))}
                    </div>

                    <div className="navigation-footer">
                        <div className="student-total-display">
                            <span>Total :</span>
                            <strong className={isSelectedStudentAbsent ? '' : getScoreClass(studentTotals[selectedStudentId], evaluation.max_score)}>
                                {isSelectedStudentAbsent
                                    ? 'ABS'
                                    : `${Number(studentTotals[selectedStudentId] || 0).toFixed(2)} / ${evaluation.max_score}`
                                }
                            </strong>
                        </div>
                        <button
                            onClick={handleSaveCurrentAndNext}
                            className="btn-next-student"
                        >
                            {isLastStudent ? (isSaving ? 'Enregistrement...' : 'Terminer la session') : 'Suivant'}
                            <ChevronsRight size={20} />
                        </button>
                    </div>
                </div>

                <div className="class-summary-panel">
                    <h3>Liste de la classe</h3>
                    <div className="summary-list">
                        {students.map(s => {
                            const total = studentTotals[s.id];
                            const isCorrected = correctedStudentIds.has(s.id);
                            const scoreColorClass = total === null ? 'score-absent' : getScoreClass(total, evaluation.max_score);
                            const scoreClass = total === null ? 'score-absent' : getScoreClass(total, evaluation.max_score);
                            return (
                                <div
                                    key={s.id}
                                    className={`summary-item ${s.id === selectedStudentId ? 'active' : ''} ${isCorrected ? 'is-corrected' : 'is-pending'}`}
                                    onClick={() => selectStudent(s.id)}
                                >
                                    <div className="student-info">
                                        <div className="status-marker">
                                            {isCorrected ? <CheckCircle size={14} className="icon-done" /> : <Circle size={14} className="icon-todo" />}
                                        </div>
                                        <span className="student-name">{s.lastname} {s.firstname}</span>
                                    </div>

                                    {/* Application de la classe de couleur ici */}
                                    <span className={`student-score ${scoreColorClass}`}>
                    {total === null ? 'ABS' : Number(total).toFixed(1)}
                </span>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default CorrectionView;