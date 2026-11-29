import { all, get, run } from '../db/index.js';
import { now } from '../util/time.js';
import { forbidden, notFound } from '../util/errors.js';

export async function courseSummaryForTeacher(teacherId) {
  return all(
    `SELECT c.*,
        (SELECT COUNT(*) FROM classes cl WHERE cl.course_id = c.id) AS class_count,
        (SELECT COUNT(DISTINCT cm.student_id) FROM classes cl
           JOIN class_members cm ON cm.class_id = cl.id WHERE cl.course_id = c.id) AS student_count,
        (SELECT COUNT(*) FROM tasks t WHERE t.course_id = c.id) AS task_count
     FROM courses c
     JOIN course_teachers ct ON ct.course_id = c.id AND ct.teacher_id = ?
     ORDER BY c.archived, c.id DESC`,
    [teacherId],
  );
}

export async function teacherCourse(teacherId, courseId) {
  const row = await get(
    `SELECT c.* FROM courses c
     JOIN course_teachers ct ON ct.course_id = c.id
     WHERE c.id = ? AND ct.teacher_id = ?`,
    [courseId, teacherId],
  );
  if (!row) throw forbidden('该课程不在你的授课范围内');
  return row;
}

export async function teacherTask(teacherId, taskId) {
  const row = await get(
    `SELECT t.*, c.name AS course_name, c.code AS course_code
     FROM tasks t JOIN courses c ON c.id = t.course_id
     WHERE t.id = ? AND t.teacher_id = ?`,
    [taskId, teacherId],
  );
  if (!row) throw notFound('任务不存在或不属于你');
  return row;
}

export async function studentTask(studentId, taskId) {
  const row = await get(
    `SELECT t.*, c.name AS course_name, c.code AS course_code
     FROM tasks t JOIN courses c ON c.id = t.course_id
     WHERE t.id = ? AND t.status = 'open' AND c.archived = 0
       AND EXISTS (
         SELECT 1 FROM class_members cm
         JOIN classes cl ON cl.id = cm.class_id
         WHERE cm.student_id = ?
           AND (t.class_id IS NULL AND cl.course_id = t.course_id OR t.class_id = cm.class_id)
       )`,
    [taskId, studentId],
  );
  if (!row) throw notFound('任务不存在或你没有访问权限');
  return row;
}

export async function studentCourses(studentId) {
  const courses = await all(
    `SELECT c.* FROM courses c
     WHERE c.archived = 0 AND EXISTS (
       SELECT 1 FROM classes cl JOIN class_members cm ON cm.class_id = cl.id
       WHERE cl.course_id = c.id AND cm.student_id = ?
     )
     ORDER BY c.id DESC`,
    [studentId],
  );
  const stamp = now();
  for (const course of courses) {
    course.teachers = await all(
      `SELECT u.id, u.name, u.email FROM users u
       JOIN course_teachers ct ON ct.teacher_id = u.id
       WHERE ct.course_id = ? AND u.status = 'active' AND u.role = 'teacher'
       ORDER BY u.id`,
      [course.id],
    );
    const stat = await get(
      `SELECT COUNT(*) AS total,
         SUM(CASE WHEN t.deadline IS NULL OR t.deadline > ? THEN 1 ELSE 0 END) AS active
       FROM tasks t
       WHERE t.status = 'open' AND t.course_id = ?
         AND EXISTS (SELECT 1 FROM class_members cm
                     WHERE cm.student_id = ? AND (t.class_id IS NULL OR cm.class_id = t.class_id))`,
      [stamp, course.id, studentId],
    );
    const pending = await get(
      `SELECT COUNT(*) AS n FROM tasks t
       WHERE t.course_id = ? AND t.status = 'open'
         AND EXISTS (SELECT 1 FROM class_members cm
                     WHERE cm.student_id = ? AND (t.class_id IS NULL OR cm.class_id = t.class_id))
         AND NOT EXISTS (
           SELECT 1 FROM submissions s WHERE s.task_id = t.id AND s.student_id = ? AND s.status <> 'returned'
         )`,
      [course.id, studentId, studentId],
    );
    course.taskTotal = Number(stat?.total || 0);
    course.taskActive = Number(stat?.active || 0);
    course.pendingCount = Number(pending?.n || 0);
  }
  return courses;
}

export async function taskRoster(task) {
  if (task.class_id) {
    return all(
      `SELECT u.id, u.name, u.student_no, cl.name AS class_name
       FROM class_members cm
       JOIN users u ON u.id = cm.student_id
       JOIN classes cl ON cl.id = cm.class_id
       WHERE cm.class_id = ? AND u.status = 'active'
       ORDER BY u.student_no, u.name`,
      [task.class_id],
    );
  }
  return all(
    `SELECT u.id, u.name, u.student_no,
        (SELECT MIN(cl2.name) FROM classes cl2
          JOIN class_members cm2 ON cm2.class_id = cl2.id
          WHERE cl2.course_id = ? AND cm2.student_id = u.id) AS class_name
     FROM users u
     WHERE u.role = 'student' AND u.status = 'active'
       AND EXISTS (
         SELECT 1 FROM classes cl JOIN class_members cm ON cm.class_id = cl.id
         WHERE cl.course_id = ? AND cm.student_id = u.id
       )
     ORDER BY u.student_no, u.name`,
    [task.course_id, task.course_id],
  );
}

export async function courseRoster(courseId) {
  return all(
    `SELECT u.id, u.name, u.student_no, u.email,
        (SELECT MIN(cl.name) FROM classes cl
          JOIN class_members cm ON cm.class_id = cl.id
          WHERE cl.course_id = ? AND cm.student_id = u.id) AS class_name,
        (SELECT MIN(cl.id) FROM classes cl
          JOIN class_members cm ON cm.class_id = cl.id
          WHERE cl.course_id = ? AND cm.student_id = u.id) AS class_id
     FROM users u
     WHERE u.role = 'student' AND u.status = 'active'
       AND EXISTS (
         SELECT 1 FROM classes cl JOIN class_members cm ON cm.class_id = cl.id
         WHERE cl.course_id = ? AND cm.student_id = u.id
       )
     ORDER BY u.student_no, u.name`,
    [courseId, courseId, courseId],
  );
}

export async function isStudentInTask(task, studentId) {
  if (task.class_id) {
    const row = await get('SELECT 1 AS ok FROM class_members WHERE class_id = ? AND student_id = ?', [task.class_id, studentId]);
    return Boolean(row);
  }
  const row = await get(
    `SELECT 1 AS ok FROM classes cl JOIN class_members cm ON cm.class_id = cl.id
     WHERE cl.course_id = ? AND cm.student_id = ?`,
    [task.course_id, studentId],
  );
  return Boolean(row);
}

export async function findOrCreateConversation(studentId, teacherId, courseId = null) {
  let row = await get('SELECT * FROM conversations WHERE student_id = ? AND teacher_id = ?', [studentId, teacherId]);
  if (!row) {
    const res = await run(
      'INSERT INTO conversations (student_id, teacher_id, course_id, last_message_at, created_at) VALUES (?, ?, ?, ?, ?)',
      [studentId, teacherId, courseId, null, now()],
    );
    row = await get('SELECT * FROM conversations WHERE id = ?', [res.insertId]);
  }
  return row;
}

export async function conversationAccess(user, conversationId) {
  const conv = await get('SELECT * FROM conversations WHERE id = ?', [conversationId]);
  if (!conv) throw notFound('会话不存在');
  if (user.role === 'admin') throw forbidden('管理员不参与私信');
  if (conv.student_id !== user.id && conv.teacher_id !== user.id) throw forbidden('无权查看该会话');
  return conv;
}

/** 学生是否属于该老师的课程（私信权限边界） */
export async function studentHasTeacher(studentId, teacherId) {
  const row = await get(
    `SELECT 1 AS ok FROM course_teachers ct
     JOIN classes cl ON cl.course_id = ct.course_id
     JOIN class_members cm ON cm.class_id = cl.id
     WHERE ct.teacher_id = ? AND cm.student_id = ?`,
    [teacherId, studentId],
  );
  return Boolean(row);
}
