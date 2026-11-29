import { get, run, tx } from '../db/index.js';
import { bad, notFound, conflict } from '../util/errors.js';
import { now } from '../util/time.js';
import { notify } from './logs.js';
import { deadlinePassed, submitPermission, submissionDetail, displayStatus } from './submissions.js';

/**
 * 统一的提交/重交逻辑（Web 与扫码 H5 共用）
 * 服务端判定截止时间，一人一任务一份，重交产生新版本
 */
export async function submitWork({ task, studentId, studentName, files, note, source = 'web', ip = null }) {
  const existing = await get('SELECT * FROM submissions WHERE task_id = ? AND student_id = ?', [task.id, studentId]);
  const permission = submitPermission(task, existing);
  if (!permission.allowed) throw conflict(permission.reason);

  const allowed = String(task.allowed_types).split(',');
  const rows = [];
  for (const id of files) {
    const file = await get('SELECT * FROM files WHERE id = ? AND owner_id = ?', [id, studentId]);
    if (!file) throw notFound('上传的文件不存在或不属于当前账号，请重新上传');
    if (Number(file.size) > Number(task.max_size_mb) * 1024 * 1024) {
      throw bad(`文件「${file.original_name}」超过 ${task.max_size_mb}MB 上限`);
    }
    if (!allowed.includes(file.kind)) throw bad(`本任务不允许上传该类型（${file.kind}）`);
    rows.push(file);
  }

  const ts = now();
  const late = deadlinePassed(task) ? 1 : 0;
  let submissionId = existing?.id;
  let versionNo = 1;

  await tx(async (q) => {
    if (!submissionId) {
      const res = await q.run(
        `INSERT INTO submissions (task_id, student_id, status, current_version, is_late, submitted_at, viewed_at,
          returned_at, graded_at, grade, comment, return_reason, is_featured, featured_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [task.id, studentId, 'submitted', 1, late, ts, null, null, null, null, null, null, 0, null, ts],
      );
      submissionId = res.insertId;
      versionNo = 1;
    } else {
      versionNo = Number(existing.current_version) + 1;
      await q.run(
        `UPDATE submissions SET status = 'submitted', current_version = ?, is_late = ?, submitted_at = ?,
          viewed_at = NULL, graded_at = NULL, grade = NULL, comment = NULL, returned_at = NULL,
          updated_at = ? WHERE id = ?`,
        [versionNo, late, ts, ts, submissionId],
      );
    }
    const version = await q.run(
      'INSERT INTO submission_versions (submission_id, version_no, note, is_late, source, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [submissionId, versionNo, note || null, late, source, ip, ts],
    );
    for (let i = 0; i < rows.length; i += 1) {
      await q.run('INSERT INTO submission_files (version_id, file_id, sort) VALUES (?, ?, ?)', [version.insertId, rows[i].id, i]);
    }
  });

  const teachers = await get(
    'SELECT u.id FROM users u JOIN course_teachers ct ON ct.teacher_id = u.id WHERE ct.course_id = ?',
    [task.course_id],
  );
  if (teachers) {
    await notify(teachers.id, {
      type: versionNo > 1 ? 'submission_updated' : 'submission_new',
      title: `${versionNo > 1 ? '重新提交' : '新提交'}：${studentName} · ${task.title}`,
      body: late ? '（逾期提交）' : null,
      link: `/teacher/tasks/${task.id}`,
    });
  }

  const detail = await submissionDetail(submissionId);
  return { submission: { ...detail, display: displayStatus(detail) }, version: versionNo, late: Boolean(late) };
}

/** 递增二维码使用次数（在提交成功后调用） */
export async function consumeToken(tokenId) {
  const row = await get('SELECT * FROM collect_tokens WHERE id = ?', [tokenId]);
  if (!row) return;
  await run('UPDATE collect_tokens SET used_count = ? WHERE id = ?', [Number(row.used_count || 0) + 1, tokenId]);
}
