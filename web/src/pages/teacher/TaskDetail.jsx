import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Download,
  FileArchive,
  FileText,
  History,
  Inbox,
  MessagesSquare,
  QrCode,
  RotateCcw,
  Star,
  Users,
  X,
} from 'lucide-react';
import { api, fmtTime, humanSize, timeLeft } from '../../lib/api.js';
import QrModal from '../../components/QrModal.jsx';
import {
  Badge,
  Button,
  ConfirmDialog,
  Empty,
  Field,
  Input,
  Loading,
  Modal,
  ProgressBar,
  StatusBadge,
  Tabs,
  Textarea,
  cn,
  toast,
} from '../../components/ui.jsx';

const STATUS_TEXT = {
  submitted: '已提交',
  viewed: '已阅',
  returned: '已打回',
  graded: '已批改',
};

function StatCard({ label, value, total, hint }) {
  return (
    <div className="rounded-lg border border-ink-200 bg-white px-3 py-2.5">
      <p className="text-[11px] text-ink-400">{label}</p>
      <p className="tabular mt-0.5 text-[19px] font-semibold leading-tight text-ink-900">
        {value}
        {total !== undefined ? <span className="text-[12px] font-normal text-ink-400"> / {total}</span> : null}
      </p>
      {hint ? <p className="mt-0.5 text-[10.5px] text-ink-400">{hint}</p> : null}
    </div>
  );
}

export default function TeacherTaskDetail() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('submissions');
  const [showQr, setShowQr] = useState(false);
  const [grading, setGrading] = useState(null);
  const [gradingBusy, setGradingBusy] = useState(false);
  const [gradeForm, setGradeForm] = useState({ grade: '', comment: '', reason: '' });
  const [confirmReturn, setConfirmReturn] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState(null);

  const load = async () => {
    const res = await api(`/teacher/tasks/${id}`);
    setData(res);
    return res;
  };

  useEffect(() => {
    load()
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const task = data?.task;
  const progress = data?.progress;
  const left = useMemo(() => timeLeft(task?.deadline), [task?.deadline]);

  const openGrading = async (submission) => {
    try {
      const res = await api(`/teacher/submissions/${submission.id}?markViewed=1`);
      setGrading(res);
      setGradeForm({
        grade: res.submission.grade || '',
        comment: res.submission.comment || '',
        reason: res.submission.return_reason || '',
      });
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const doGrade = async () => {
    setGradingBusy(true);
    try {
      await api(`/teacher/submissions/${grading.submission.id}/grade`, {
        method: 'POST',
        body: { grade: gradeForm.grade, comment: gradeForm.comment },
      });
      toast.success('已批改，学生将收到通知');
      setGrading(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setGradingBusy(false);
    }
  };

  const doReturn = async () => {
    setGradingBusy(true);
    try {
      await api(`/teacher/submissions/${grading.submission.id}/return`, {
        method: 'POST',
        body: { reason: gradeForm.reason },
      });
      toast.success('已打回，学生可重新提交');
      setConfirmReturn(false);
      setGrading(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setGradingBusy(false);
    }
  };

  const toggleFeature = async (submission, featured) => {
    try {
      await api(`/teacher/submissions/${submission.id}/feature`, { method: 'POST', body: { featured } });
      toast.success(featured ? '已加入优秀展示' : '已撤销展示');
      if (grading) {
        const res = await api(`/teacher/submissions/${submission.id}`);
        setGrading(res);
      }
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const saveEdit = async () => {
    try {
      await api(`/teacher/tasks/${id}`, {
        method: 'PATCH',
        body: {
          title: editForm.title,
          description: editForm.description,
          deadline: editForm.deadline ? editForm.deadline.replace('T', ' ') : null,
          noteRequired: editForm.noteRequired,
          allowLate: editForm.allowLate,
          maxSizeMB: Number(editForm.maxSizeMB),
        },
      });
      toast.success('已保存');
      setEditing(false);
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const toggleStatus = async () => {
    try {
      await api(`/teacher/tasks/${id}`, { method: 'PATCH', body: { status: task.status === 'open' ? 'closed' : 'open' } });
      toast.success(task.status === 'open' ? '任务已关闭，学生不能再提交' : '任务已重新开放');
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (loading) return <Loading />;
  if (!data) return null;

  const submissions = data.submissions || [];

  return (
    <div>
      <Link to="/teacher/tasks" className="mb-3 inline-flex items-center gap-1 text-[12px] text-ink-400 hover:text-ink-900">
        <ArrowLeft size={13} /> 返回任务列表
      </Link>

      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] font-semibold tracking-tight text-ink-900">{task.title}</h1>
            <StatusBadge code={task.status} />
            {left.passed ? <Badge tone="muted">已截止</Badge> : null}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-ink-500">
            <span>{task.course_name}</span>
            <span>{task.class_name || '全课程'}</span>
            <span className="inline-flex items-center gap-1">
              <CalendarClock size={12} /> {task.deadline ? fmtTime(task.deadline) : '不限截止'}
            </span>
            <span>允许 {String(task.allowed_types).split(',').map((t) => ({ file: '文件', image: '图片', video: '视频' }[t])).join(' / ')}</span>
            <span>≤ {task.max_size_mb}MB</span>
            <span>{task.note_required ? '备注必填' : '备注选填'}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setShowQr(true)}>
            <QrCode size={14} /> 二维码
          </Button>
          <a href={`/api/teacher/tasks/${task.id}/export`}>
            <Button variant="outline" size="sm">
              <FileArchive size={14} /> 打包下载
            </Button>
          </a>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setEditForm({
                title: task.title,
                description: task.description || '',
                deadline: task.deadline ? String(task.deadline).replace(' ', 'T').slice(0, 16) : '',
                noteRequired: Number(task.note_required) === 1,
                allowLate: Number(task.allow_late) === 1,
                maxSizeMB: String(task.max_size_mb),
              });
              setEditing(true);
            }}
          >
            编辑
          </Button>
          <Button variant={task.status === 'open' ? 'subtle' : 'primary'} size="sm" onClick={toggleStatus}>
            {task.status === 'open' ? '关闭任务' : '重新开放'}
          </Button>
        </div>
      </div>

      <div className="mb-5 card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <span className="tabular text-[22px] font-semibold text-ink-900">{progress.submitted}</span>
            <span className="text-[13px] text-ink-400">/ {progress.expected} 已交</span>
            {progress.notSubmitted > 0 ? <Badge tone="dark">{progress.notSubmitted} 人未交</Badge> : <Badge tone="default">已收齐</Badge>}
          </div>
          <div className="flex gap-2 text-[11.5px] text-ink-500">
            <span>已阅 {progress.viewed}</span>
            <span>·</span>
            <span>已批改 {progress.graded}</span>
            <span>·</span>
            <span>已打回 {progress.returned}</span>
            {progress.late ? (
              <>
                <span>·</span>
                <span>逾期 {progress.late}</span>
              </>
            ) : null}
          </div>
        </div>
        <ProgressBar value={progress.expected ? progress.submitted / progress.expected : 0} />
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatCard label="已收" value={progress.submitted} total={progress.expected} />
          <StatCard label="未交" value={progress.notSubmitted} hint={progress.notSubmitted ? '可在下方「未交名单」查看' : '全部交齐'} />
          <StatCard label="待批阅" value={progress.pendingReview} hint="已提交 + 已阅" />
          <StatCard label="优秀展示" value={progress.featured} hint="全班可见" />
        </div>
      </div>

      <div className="mb-4">
        <Tabs
          tabs={[
            { value: 'submissions', label: '提交列表', count: submissions.length },
            { value: 'missing', label: '未交名单', count: data.missing.length },
            { value: 'tokens', label: '二维码记录', count: data.tokens.length },
          ]}
          value={tab}
          onChange={setTab}
        />
      </div>

      {tab === 'submissions' ? (
        submissions.length === 0 ? (
          <div className="card">
            <Empty icon={Inbox} title="还没有人提交" description="把二维码投屏，或用链接发给学生" action={<Button size="sm" onClick={() => setShowQr(true)}><QrCode size={14} /> 生成二维码</Button>} />
          </div>
        ) : (
          <div className="card overflow-hidden">
            <div className="hidden grid-cols-[1.4fr_100px_140px_90px_150px] gap-3 border-b border-ink-100 bg-ink-50/60 px-4 py-2 text-[11px] font-medium text-ink-500 lg:grid">
              <span>学生</span>
              <span>状态</span>
              <span>提交时间</span>
              <span>版本</span>
              <span className="text-right">操作</span>
            </div>
            <ul className="divide-y divide-ink-100">
              {submissions.map((sub) => (
                <li key={sub.id} className="grid grid-cols-1 items-center gap-2 px-4 py-3 hover:bg-ink-50/40 lg:grid-cols-[1.4fr_100px_140px_90px_150px] lg:gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-[13px] font-medium text-ink-900">{sub.name}</p>
                      {sub.student_no ? <span className="text-[11px] text-ink-400">{sub.student_no}</span> : null}
                      {sub.is_featured ? <Star size={12} className="fill-ink-900 text-ink-900" /> : null}
                    </div>
                    {sub.class_name ? <p className="mt-0.5 text-[11px] text-ink-400">{sub.class_name}</p> : null}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <StatusBadge code={sub.status} />
                    {sub.is_late ? <Badge tone="outline">逾期</Badge> : null}
                  </div>
                  <div className="text-[11.5px] text-ink-500">
                    {fmtTime(sub.submitted_at)}
                    {sub.grade ? <span className="ml-2 rounded bg-ink-100 px-1.5 py-0.5 text-[11px] text-ink-800">{sub.grade} 分</span> : null}
                  </div>
                  <div className="text-[11.5px] text-ink-500">v{sub.current_version} · {sub.version_count} 版</div>
                  <div className="flex items-center gap-2 lg:justify-end">
                    <Button size="sm" variant="outline" onClick={() => openGrading(sub)}>
                      批改
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )
      ) : null}

      {tab === 'missing' ? (
        data.missing.length === 0 ? (
          <div className="card">
            <Empty icon={CheckCircle2} title="全班已交齐" description="没有未提交的学生" />
          </div>
        ) : (
          <div className="card p-4">
            <p className="mb-3 text-[12px] text-ink-500">以下 {data.missing.length} 名同学尚未提交（名单实时基于班级成员）</p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {data.missing.map((s) => (
                <div key={s.id} className="flex items-center gap-2 rounded-lg border border-ink-200 px-3 py-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ink-100 text-[11px] font-medium text-ink-700">
                    {String(s.name).slice(0, 1)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] text-ink-900">{s.name}</p>
                    <p className="text-[11px] text-ink-400">{s.student_no || '无学号'}</p>
                  </div>
                  <Badge tone="outline" className="ml-auto">
                    未交
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        )
      ) : null}

      {tab === 'tokens' ? (
        data.tokens.length === 0 ? (
          <div className="card">
            <Empty icon={QrCode} title="还没有生成二维码" description="点击右上角「二维码」生成收集码" />
          </div>
        ) : (
          <div className="card overflow-hidden">
            <ul className="divide-y divide-ink-100">
              {data.tokens.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-[11.5px] text-ink-500">{t.token}</p>
                    <p className="mt-0.5 text-[11px] text-ink-400">
                      创建 {fmtTime(t.created_at)} · 过期 {fmtTime(t.expires_at)} · 已用 {t.used_count} 次
                      {Number(t.max_submits) > 0 ? ` / 上限 ${t.max_submits}` : ''}
                    </p>
                  </div>
                  {Number(t.revoked) === 1 ? <Badge tone="muted">已作废</Badge> : t.expired ? <Badge tone="outline">已过期</Badge> : <Badge tone="default">有效</Badge>}
                  <a href={t.url} target="_blank" rel="noreferrer" className="text-[11.5px] text-ink-500 hover:text-ink-900">
                    打开链接
                  </a>
                  {Number(t.revoked) === 0 && !t.expired ? (
                    <button
                      onClick={async () => {
                        await api(`/teacher/tokens/${t.id}/revoke`, { method: 'POST', body: {} });
                        toast.success('已作废');
                        load();
                      }}
                      className="text-[11.5px] text-ink-500 hover:text-ink-900"
                    >
                      作废
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        )
      ) : null}

      <QrModal open={showQr} task={task} onClose={() => setShowQr(false)} />

      {/* 批改面板 */}
      <Modal
        open={!!grading}
        onClose={() => setGrading(null)}
        title="批改作业"
        description={grading ? `${grading.student?.name} ${grading.student?.student_no || ''} · v${grading.submission.current_version}` : ''}
        width="max-w-3xl"
        footer={
          grading ? (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => toggleFeature(grading.submission, Number(grading.submission.is_featured) !== 1)}
              >
                <Star size={14} className={Number(grading.submission.is_featured) === 1 ? 'fill-ink-900' : ''} />
                {Number(grading.submission.is_featured) === 1 ? '撤销展示' : '设为优秀'}
              </Button>
              <div className="flex-1" />
              <Button variant="outline" size="sm" onClick={() => setConfirmReturn(true)}>
                <RotateCcw size={14} /> 打回重交
              </Button>
              <Button size="sm" loading={gradingBusy} onClick={doGrade}>
                <CheckCircle2 size={14} /> 完成批改
              </Button>
            </>
          ) : null
        }
      >
        {grading ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-ink-400">
              <StatusBadge code={grading.submission.status} />
              <span>提交 {fmtTime(grading.submission.submitted_at)}</span>
              {grading.submission.is_late ? <Badge tone="outline">逾期</Badge> : null}
              <span>历史 {grading.submission.versions.length} 个版本</span>
            </div>

            {grading.submission.return_reason ? (
              <div className="flex gap-2 rounded-lg border border-ink-300 bg-ink-50 px-3 py-2">
                <AlertTriangle size={14} className="mt-0.5 text-ink-700" />
                <p className="text-[12px] leading-6 text-ink-700">上次打回原因：{grading.submission.return_reason}</p>
              </div>
            ) : null}

            <div>
              <p className="mb-1.5 text-[12px] font-medium text-ink-700">学生备注</p>
              <p className="whitespace-pre-wrap rounded-lg bg-ink-50 px-3 py-2 text-[12.5px] leading-6 text-ink-700">
                {grading.submission.current?.note || '（无备注）'}
              </p>
            </div>

            <div>
              <p className="mb-1.5 text-[12px] font-medium text-ink-700">提交文件</p>
              {grading.submission.current?.files?.length ? (
                <ul className="space-y-1.5">
                  {grading.submission.current.files.map((f) => (
                    <li key={f.id} className="flex items-center gap-2 rounded-lg border border-ink-200 px-3 py-2">
                      <FileText size={14} className="text-ink-400" />
                      <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink-800">{f.name}</span>
                      <span className="tabular text-[11px] text-ink-400">{humanSize(f.size)}</span>
                      {f.kind === 'image' ? (
                        <a href={`/api/files/${f.id}?inline=1`} target="_blank" rel="noreferrer" className="text-[11.5px] text-ink-500 hover:text-ink-900">
                          预览
                        </a>
                      ) : null}
                      <a href={`/api/files/${f.id}`} className="inline-flex items-center gap-1 text-[11.5px] text-ink-500 hover:text-ink-900">
                        <Download size={12} /> 下载
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[12px] text-ink-400">没有附件</p>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-[120px_1fr]">
              <Field label="分数（可选）">
                <Input value={gradeForm.grade} onChange={(e) => setGradeForm((f) => ({ ...f, grade: e.target.value }))} placeholder="如 95" maxLength={16} />
              </Field>
              <Field label="批语（可选）">
                <Textarea
                  className="min-h-[68px]"
                  value={gradeForm.comment}
                  onChange={(e) => setGradeForm((f) => ({ ...f, comment: e.target.value }))}
                  placeholder="对本次作业的评语，学生可见"
                  maxLength={1000}
                />
              </Field>
            </div>

            <div className="border-t border-ink-100 pt-3">
              <p className="mb-1.5 text-[12px] font-medium text-ink-700">打回原因（打回时必填，学生可见）</p>
              <Textarea
                className="min-h-[60px]"
                value={gradeForm.reason}
                onChange={(e) => setGradeForm((f) => ({ ...f, reason: e.target.value }))}
                placeholder="例如：缺少实验截图，请补充后重新提交"
                maxLength={500}
              />
            </div>

            {grading.submission.versions.length > 1 ? (
              <div className="border-t border-ink-100 pt-3">
                <p className="mb-2 flex items-center gap-1 text-[12px] font-medium text-ink-700">
                  <History size={13} /> 历史版本
                </p>
                <ul className="space-y-1">
                  {grading.submission.versions.map((v) => (
                    <li key={v.id} className="flex items-center gap-3 text-[11.5px] text-ink-500">
                      <span className={cn('w-7 font-medium', v.version_no === grading.submission.current_version && 'text-ink-900')}>v{v.version_no}</span>
                      <span className="w-28 text-[11px] text-ink-400">{fmtTime(v.created_at)}</span>
                      <span className="min-w-0 flex-1 truncate">{v.note || '—'}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={confirmReturn}
        title="确认打回该作业？"
        message={gradeForm.reason ? `打回原因：${gradeForm.reason}` : '请先在批改面板填写「打回原因」，学生将看到该原因并可重新提交。'}
        confirmText="确认打回"
        loading={gradingBusy}
        onCancel={() => setConfirmReturn(false)}
        onConfirm={() => {
          if (!gradeForm.reason.trim()) {
            toast.error('请填写打回原因');
            setConfirmReturn(false);
            return;
          }
          doReturn();
        }}
      />

      <Modal
        open={editing}
        onClose={() => setEditing(false)}
        title="编辑任务"
        width="max-w-lg"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setEditing(false)}>
              取消
            </Button>
            <Button size="sm" onClick={saveEdit}>
              保存
            </Button>
          </>
        }
      >
        {editForm ? (
          <div className="space-y-3.5">
            <Field label="作业名称">
              <Input value={editForm.title} onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))} />
            </Field>
            <Field label="作业说明">
              <Textarea value={editForm.description} onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="截止时间">
                <Input type="datetime-local" value={editForm.deadline} onChange={(e) => setEditForm((f) => ({ ...f, deadline: e.target.value }))} />
              </Field>
              <Field label="单文件上限（MB）">
                <Input type="number" value={editForm.maxSizeMB} onChange={(e) => setEditForm((f) => ({ ...f, maxSizeMB: e.target.value }))} />
              </Field>
            </div>
            <div className="flex gap-5 pt-1">
              <label className="flex items-center gap-2 text-[12.5px] text-ink-700">
                <input
                  type="checkbox"
                  checked={editForm.noteRequired}
                  onChange={(e) => setEditForm((f) => ({ ...f, noteRequired: e.target.checked }))}
                />
                备注必填
              </label>
              <label className="flex items-center gap-2 text-[12.5px] text-ink-700">
                <input
                  type="checkbox"
                  checked={editForm.allowLate}
                  onChange={(e) => setEditForm((f) => ({ ...f, allowLate: e.target.checked }))}
                />
                允许逾期补交
              </label>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
