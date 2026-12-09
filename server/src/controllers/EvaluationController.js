const db = require('../../config/database');

// MySQL refuse un NaN (mysql2 l'injecte tel quel dans la requête) : toute valeur
// non numérique doit devenir NULL, sinon l'INSERT échoue et la transaction est annulée.
const toDbNumber = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const n = Number(typeof value === 'string' ? value.replace(',', '.').trim() : value);
    return Number.isFinite(n) ? n : null;
};

// Une erreur 500 était renvoyée sans aucune trace : on la journalise toujours
// (pm2 logs prolixe-v2) et on renvoie au client un message lisible.
const fail = (res, where, error, status = 500) => {
    console.error(`❌ EvaluationController.${where} :`, error.code || '', error.message);
    const message = status === 500
        ? `Erreur serveur : ${error.sqlMessage || error.message}`
        : error.message;
    return res.status(status).json({ success: false, message, error: error.message });
};

// Les colonnes decimal(5,2) n'acceptent pas plus de 999.99.
const MAX_DECIMAL = 999.99;

class ValidationError extends Error {}

/**
 * Nettoie le formulaire d'une évaluation avant d'écrire en base.
 * Les points vides (champ effacé, « 2,5 » refusé par le navigateur…) valaient ''
 * et MySQL rejetait toute l'évaluation (decimal NOT NULL) : ils valent désormais 0.
 */
const cleanEvaluationInput = (body, { requireClass }) => {
    const title = String(body.title ?? '').trim().slice(0, 150);
    if (!title) throw new ValidationError("Le titre de l'évaluation est obligatoire.");
    if (requireClass && !toDbNumber(body.class_id)) throw new ValidationError('Choisissez une classe.');
    const evaluation_date = String(body.evaluation_date ?? '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(evaluation_date)) throw new ValidationError("La date de l'évaluation est invalide.");

    const criteria = Array.isArray(body.criteria) ? body.criteria.map((c, i) => {
        const points = toDbNumber(c.max_points) ?? 0;
        if (points < 0 || points > MAX_DECIMAL) {
            throw new ValidationError(`Critère n° ${i + 1} : ${points} points n'est pas possible (entre 0 et ${MAX_DECIMAL}).`);
        }
        return {
            id: toDbNumber(c.id),
            name: String(c.name ?? '').trim(),
            section_name: String(c.section_name ?? '').trim().slice(0, 100) || 'Général',
            description: c.description || null,
            max_points: points,
        };
    }) : null;

    let max_score = toDbNumber(body.max_score);
    if (max_score === null) max_score = 20;
    if (max_score < 0 || max_score > MAX_DECIMAL) throw new ValidationError(`Le total (${max_score}) dépasse ${MAX_DECIMAL} points.`);

    return {
        title,
        evaluation_date,
        max_score,
        folder: String(body.folder ?? '').trim().slice(0, 100),
        class_id: toDbNumber(body.class_id),
        subject_id: toDbNumber(body.subject_id),
        journal_id: toDbNumber(body.journal_id),
        journal_entry_id: toDbNumber(body.journal_entry_id),
        global_comment: body.global_comment || null,
        criteria,
    };
};

exports.getEvaluations = async (req, res) => {
    const { journalId } = req.query;
    const user_id = req.user.id;

    if (!journalId) return res.status(400).json({ message: "L'ID du journal est requis." });

    try {
        const [evaluations] = await db.query(`
            SELECT e.*, c.name as class_name, s.name as subject_name
            FROM EVALUATIONS e
                     JOIN CLASSES c ON e.class_id = c.id
                     JOIN JOURNALS j ON e.journal_id = j.id
                     LEFT JOIN SUBJECTS s ON e.subject_id = s.id
            WHERE e.journal_id = ? AND j.user_id = ?
            ORDER BY e.evaluation_date DESC
        `, [journalId, user_id]);

        res.json({ success: true, data: evaluations });
    } catch (error) {
        fail(res, 'getEvaluations', error);
    }
};

/**
 * Récupère une évaluation spécifique avec ses critères triés.
 */
exports.getEvaluationById = async (req, res) => {
    const { id } = req.params;
    const user_id = req.user.id;

    try {
        const [evaluationResult] = await db.query(`
            SELECT e.*, c.name as class_name 
            FROM EVALUATIONS e
            JOIN JOURNALS j ON e.journal_id = j.id
            JOIN CLASSES c ON e.class_id = c.id
            WHERE e.id = ? AND j.user_id = ?
        `, [id, user_id]);

        if (evaluationResult.length === 0) {
            return res.status(404).json({ success: false, message: "Évaluation non trouvée." });
        }

        const evaluation = evaluationResult[0];

        const [criteria] = await db.query(`
            SELECT * FROM EVALUATION_CRITERIA 
            WHERE evaluation_id = ? 
            ORDER BY display_order ASC
        `, [id]);

        res.json({ success: true, data: { ...evaluation, criteria } });
    } catch (error) {
        fail(res, 'getEvaluationById', error);
    }
};

exports.createEvaluation = async (req, res) => {
    let data;
    try { data = cleanEvaluationInput(req.body, { requireClass: true }); }
    catch (error) { return fail(res, 'createEvaluation', error, error instanceof ValidationError ? 400 : 500); }
    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();
        const [result] = await connection.query(
            `INSERT INTO EVALUATIONS (title, class_id, journal_id, subject_id, journal_entry_id, evaluation_date, max_score, global_comment, folder)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [data.title, data.class_id, data.journal_id, data.subject_id, data.journal_entry_id, data.evaluation_date, data.max_score, data.global_comment, data.folder]
        );
        const evaluationId = result.insertId;

        if (data.criteria) {
            for (let i = 0; i < data.criteria.length; i++) {
                const c = data.criteria[i];
                await connection.query(
                    `INSERT INTO EVALUATION_CRITERIA (evaluation_id, name, section_name, description, max_points, display_order) 
                     VALUES (?, ?, ?, ?, ?, ?)`,
                    [evaluationId, c.name, c.section_name, c.description, c.max_points, i]
                );
            }
        }
        await connection.commit();
        res.status(201).json({ success: true, id: evaluationId });
    } catch (error) {
        await connection.rollback();
        fail(res, 'createEvaluation', error);
    } finally { connection.release(); }
};

exports.updateEvaluation = async (req, res) => {
    const { id } = req.params;
    const user_id = req.user.id;
    let data;
    try { data = cleanEvaluationInput(req.body, { requireClass: false }); }
    catch (error) { return fail(res, 'updateEvaluation', error, error instanceof ValidationError ? 400 : 500); }
    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();
        // Seul le propriétaire du journal peut modifier l'évaluation (et ses critères).
        const [owned] = await connection.query(`
            SELECT e.id FROM EVALUATIONS e JOIN JOURNALS j ON e.journal_id = j.id
            WHERE e.id = ? AND j.user_id = ?`, [id, user_id]);
        if (owned.length === 0) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Évaluation introuvable.' });
        }
        await connection.query(`
            UPDATE EVALUATIONS SET title = ?, evaluation_date = ?, max_score = ?, folder = ?
            WHERE id = ?
        `, [data.title, data.evaluation_date, data.max_score, data.folder, id]);

        if (data.criteria) {
            const currentIds = data.criteria.filter(c => c.id).map(c => c.id);
            if (currentIds.length > 0) {
                await connection.query(`DELETE FROM EVALUATION_CRITERIA WHERE evaluation_id = ? AND id NOT IN (?)`, [id, currentIds]);
            } else {
                await connection.query(`DELETE FROM EVALUATION_CRITERIA WHERE evaluation_id = ?`, [id]);
            }

            for (let i = 0; i < data.criteria.length; i++) {
                const c = data.criteria[i];
                if (c.id) {
                    await connection.query(
                        `UPDATE EVALUATION_CRITERIA SET name = ?, section_name = ?, max_points = ?, display_order = ? 
                         WHERE id = ? AND evaluation_id = ?`,
                        [c.name, c.section_name, c.max_points, i, c.id, id]
                    );
                } else {
                    await connection.query(
                        `INSERT INTO EVALUATION_CRITERIA (evaluation_id, name, section_name, max_points, display_order) 
                         VALUES (?, ?, ?, ?, ?)`,
                        [id, c.name, c.section_name, c.max_points, i]
                    );
                }
            }
        }
        await connection.commit();
        res.json({ success: true });
    } catch (error) {
        await connection.rollback();
        fail(res, 'updateEvaluation', error);
    } finally { connection.release(); }
};

exports.getEvaluationForGrading = async (req, res) => {
    const { id } = req.params;
    const user_id = req.user.id;
    try {
        const [evals] = await db.query(`
            SELECT e.*, c.name as class_name FROM EVALUATIONS e 
            JOIN JOURNALS j ON e.journal_id = j.id JOIN CLASSES c ON e.class_id = c.id
            WHERE e.id = ? AND j.user_id = ?`, [id, user_id]);
        if (evals.length === 0) return res.status(404).json({ message: "Introuvable" });

        const evaluation = evals[0];
        const [students] = await db.query('SELECT id, firstname, lastname FROM STUDENTS WHERE class_id = ? ORDER BY lastname, firstname', [evaluation.class_id]);
        const [criteria] = await db.query('SELECT * FROM EVALUATION_CRITERIA WHERE evaluation_id = ? ORDER BY display_order ASC', [id]);
        const [grades] = await db.query('SELECT * FROM STUDENT_GRADES WHERE evaluation_id = ?', [id]);
        const [criteriaGrades] = await db.query(`
            SELECT scg.* FROM STUDENT_CRITERIA_GRADES scg
            JOIN EVALUATION_CRITERIA ec ON scg.criterion_id = ec.id WHERE ec.evaluation_id = ?`, [id]);

        res.json({ success: true, data: { evaluation, students, criteria, grades, criteriaGrades } });
    } catch (error) { fail(res, 'getEvaluationForGrading', error); }
};

exports.saveDetailedGrades = async (req, res) => {
    const { evaluationId } = req.params;
    const { studentGrades, is_corrected, is_completed } = req.body;
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        for (const sg of studentGrades) {
            // Le bilan général (sg.comment) doit être persisté : sans lui, il disparaît
            // au rechargement de la correction et n'apparaît jamais dans l'export PDF.
            try {
                await connection.query(`
                    INSERT INTO STUDENT_GRADES (evaluation_id, student_id, score, is_absent, comment)
                    VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE score = VALUES(score), is_absent = VALUES(is_absent), comment = VALUES(comment)`,
                    [evaluationId, sg.student_id, toDbNumber(sg.total_score) || 0, sg.is_absent || false, sg.comment || null]);
            } catch (error) {
                if (error.code !== 'ER_BAD_FIELD_ERROR' || !/comment/i.test(error.message || '')) throw error;
                // Base sans colonne STUDENT_GRADES.comment : on sauvegarde au moins les notes.
                console.warn("STUDENT_GRADES.comment absent : le bilan général n'est pas enregistré. " +
                    'Correctif : ALTER TABLE STUDENT_GRADES ADD COLUMN comment TEXT NULL;');
                await connection.query(`
                    INSERT INTO STUDENT_GRADES (evaluation_id, student_id, score, is_absent)
                    VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE score = VALUES(score), is_absent = VALUES(is_absent)`,
                    [evaluationId, sg.student_id, toDbNumber(sg.total_score) || 0, sg.is_absent || false]);
            }

            if (sg.criteria_scores) {
                for (const cs of sg.criteria_scores) {
                    await connection.query(`
                        INSERT INTO STUDENT_CRITERIA_GRADES (student_id, criterion_id, score_obtained, comment)
                        VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE score_obtained = VALUES(score_obtained), comment = VALUES(comment)`,
                        [sg.student_id, cs.criterion_id, toDbNumber(cs.score), cs.comment || null]);
                }
            }
        }
        await connection.query(`UPDATE EVALUATIONS SET is_completed = ?, is_corrected = ? WHERE id = ?`, [is_completed, is_corrected, evaluationId]);
        await connection.commit();
        res.json({ success: true });
    } catch (error) { await connection.rollback(); fail(res, 'saveDetailedGrades', error); }
    finally { connection.release(); }
};

exports.deleteEvaluation = async (req, res) => {
    const { id } = req.params;
    const user_id = req.user.id;
    try {
        await db.query(`DELETE e FROM EVALUATIONS e JOIN JOURNALS j ON e.journal_id = j.id WHERE e.id = ? AND j.user_id = ?`, [id, user_id]);
        res.json({ success: true });
    } catch (error) { fail(res, 'deleteEvaluation', error); }
};

exports.getEvaluationTemplates = async (req, res) => {
    const user_id = req.user.id;
    try {
        const [templates] = await db.query(`SELECT e.id, e.title, e.max_score, j.name as journal_name FROM EVALUATIONS e JOIN JOURNALS j ON e.journal_id = j.id WHERE j.user_id = ?`, [user_id]);
        res.json({ success: true, data: templates });
    } catch (error) { fail(res, 'getEvaluationTemplates', error); }
};