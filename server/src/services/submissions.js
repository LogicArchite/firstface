import { all, get } from '../db/index.js';
import { isPast } from '../util/time.js';

export const STATUS_LABEL = {
  none: '未提交',
  submitted: '已提交',
  viewed: '已阅',
  returned: '已打回',
  graded: '已批改',
};

export function displayStatus(submission) {
  if (!submission) return { code: 'none', label: STATUS_LABEL.none };
  return { code: submission.status, label: STATUS_LABEL[submission.status] || submission.status };
}

export function deadlinePassed(task) {
  return Boolean(task?.deadline) && isPast(task.deadline);
}

/** 学生能否（重新）提交：截止时间由服务端判定 */
export function submitPermission(task, submission) {
  if (!task || task.status !== 'open') return { allowed: false, reason: '任务已关闭', late: false };
  const late = deadlinePassed(task);
  if (!submission) {
    if (late && !task.allow_late) return { allowed: false, reason: '已过截止时间且本任务不允许补交', late };
    return { allowed: true, late, mode: 'create' };
  }
  if (submission.status === 'returned') return { allowed: true, late, mode: 'resubmit' };
  if (submission.status === 'viewed' || submission.status === 'graded') {
    return { allowed: false, reason: '老师已查阅该作业，已锁定', late };
  }
  if (late && !task.allow_late) return { allowed: false, reason: '已过截止时间，不能修改', late };
  return { allowed: true, late, mode: 'update' };
}

export async function versionFiles(versionId) {
  return all(
    `SELECT f.id, f.original_name AS name, f.mime, f.size, f.kind, f.sha256, f.created_at
     FROM submission_files sf JOIN files f ON f.id = sf.file_id
     WHERE sf.version_id = ? ORDER BY sf.sort, f.id`,
    [versionId],
  );
}

export async function submissionDetail(submissionId) {
  const submission = await get('SELECT * FROM submissions WHERE id = ?', [submissionId]);
  if (!submission) return null;
  const versions = await all(
    'SELECT * FROM submission_versions WHERE submission_id = ? ORDER BY version_no DESC',
    [submissionId],
  );
  for (const v of versions) v.files = await versionFiles(v.id);
  submission.versions = versions;
  submission.current = versions.find((v) => v.version_no === submission.current_version) || versions[0] || null;
  return submission;
}

export async function taskSubmissions(taskId) {
  return all(
    `SELECT s.*, u.name, u.student_no,
        (SELECT COUNT(*) FROM submission_versions v WHERE v.submission_id = s.id) AS version_count,
        (SELECT MIN(cl.name) FROM classes cl JOIN class_members cm ON cm.class_id = cl.id
          WHERE cm.student_id = s.student_id) AS class_name
     FROM submissions s JOIN users u ON u.id = s.student_id
     WHERE s.task_id = ?
     ORDER BY s.submitted_at DESC`,
    [taskId],
  );
}

export async function taskProgress(task) {
  const roster = await get(
    task.class_id
      ? "SELECT COUNT(*) AS n FROM class_members cm JOIN users u ON u.id = cm.student_id WHERE cm.class_id = ? AND u.status = 'active'"
      : `SELECT COUNT(*) AS n FROM users u
         WHERE u.role = 'student' AND u.status = 'active' AND EXISTS (
           SELECT 1 FROM classes cl JOIN class_members cm ON cm.class_id = cl.id
           WHERE cl.course_id = ? AND cm.student_id = u.id
         )`,
    [task.class_id || task.course_id],
  );
  const stats = await get(
    `SELECT COUNT(*) AS submitted,
        SUM(CASE WHEN s.status = 'viewed' THEN 1 ELSE 0 END) AS viewed,
        SUM(CASE WHEN s.status = 'graded' THEN 1 ELSE 0 END) AS graded,
        SUM(CASE WHEN s.status = 'returned' THEN 1 ELSE 0 END) AS returned,
        SUM(CASE WHEN s.status = 'submitted' THEN 1 ELSE 0 END) AS pending_review,
        SUM(CASE WHEN s.is_late = 1 THEN 1 ELSE 0 END) AS late,
        SUM(CASE WHEN s.is_featured = 1 THEN 1 ELSE 0 END) AS featured
     FROM submissions s WHERE s.task_id = ?`,
    [task.id],
  );
  const expected = Number(roster?.n || 0);
  const submitted = Number(stats?.submitted || 0);
  return {
    expected,
    submitted,
    notSubmitted: Math.max(0, expected - submitted),
    viewed: Number(stats?.viewed || 0),
    graded: Number(stats?.graded || 0),
    returned: Number(stats?.returned || 0),
    pendingReview: Number(stats?.pending_review || 0),
    late: Number(stats?.late || 0),
    featured: Number(stats?.featured || 0),
  };
}

export async function missingStudents(task) {
  const scope = task.class_id ? 'cm.class_id = ?' : 'cl.course_id = ?';
  const scopeValue = task.class_id || task.course_id;
  return all(
    `SELECT u.id, u.name, u.student_no FROM users u
     WHERE u.role = 'student' AND u.status = 'active'
       AND EXISTS (
         SELECT 1 FROM classes cl JOIN class_members cm ON cm.class_id = cl.id
         WHERE cm.student_id = u.id AND ${scope}
       )
       AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.task_id = ? AND s.student_id = u.id)
     ORDER BY u.student_no, u.name`,
    [scopeValue, task.id],
  );
}
