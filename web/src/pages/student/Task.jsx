import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Clock, Download, FileText, History, Lock, MessageSquare, Send, Upload } from 'lucide-react';
import { api, fmtTime, humanSize, timeLeft } from '../../lib/api.js';
import { Avatar, Badge, Button, Empty, Field, Loading, StatusBadge, Textarea, cn, toast } from '../../components/ui.jsx';
import { FileList, Uploader, KIND_LABEL } from '../../components/Uploader.jsx';

export default function StudentTask() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [files, setFiles] = useState([]);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [preview, setPreview] = useState(null);
  const [showHistory, setShowHistory] = useState(false);

  const load = async () => {
    const res = await api(`/student/tasks/${id}`);
    setData(res);
    setNote(res.submission?.current?.note || '');
  };

  useEffect(() => {
    load()
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const task = data?.task;
  const submission = data?.submission;
  const permission = data?.permission;
  const left = useMemo(() => timeLeft(task?.deadline), [task?.deadline]);

  const messageTeacher = async () => {
    if (!data?.teacher) return toast.error('该课程暂未分配老师');
    try {
      await api('/messages/conversations', { method: 'POST', body: { peerId: data.teacher.id } });
      navigate('/student/messages');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const submit = async () => {
    if (!files.length) return toast.error('请先上传作业文件');
    if (task.note_required && !note.trim()) return toast.error('本任务要求填写备注');
    setSubmitting(true);
    try {
      const res = await api(`/student/tasks/${id}/submit`, {
        method: 'POST',
        body: { files: files.map((f) => f.id), note },
      });
      toast.success(submission ? `已更新为 v${res.version}` : '提交成功');
      setFiles([]);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <Loading />;
  if (!data) return null;

  const locked = !permission.allowed;

  return (
    <div>
      <Link to={`/student/courses/${task.course_id}`} className="mb-3 inline-flex items-center gap-1 text-[12px] text-ink-400 hover:text-ink-900">
        <ArrowLeft size={13} /> 返回 {task.course_name}
      </Link>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] font-semibold tracking-tight text-ink-900">{task.title}</h1>
            <StatusBadge code={submission?.display?.code || 'none'} label={submission?.display?.label} />
            {submission?.is_featured ? <Badge tone="dark">优秀展示</Badge> : null}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-ink-500">
            <span className="inline-flex items-center gap-1">
              <Clock size={12} /> {task.deadline ? `截止 ${fmtTime(task.deadline)}` : '不限截止时间'}
            </span>
            <span className={cn('inline-flex items-center gap-1', left.urgent && !left.passed && 'font-medium text-ink-900')}>
              {left.text}
            </span>
            <span>允许：{String(task.allowed_types).split(',').map((t) => KIND_LABEL[t]).join(' / ')}</span>
            <span>单文件 ≤ {task.max_size_mb}MB</span>
            <span>{task.note_required ? '备注必填' : '备注选填'}</span>
            <span>{task.allow_late ? '允许逾期补交' : '逾期不可补交'}</span>
          </div>
        </div>
        {data.teacher ? (
          <div className="flex items-center gap-2 rounded-full border border-ink-200 bg-white py-1 pl-1 pr-2">
            <Avatar name={data.teacher.name} size={26} dark />
            <span className="text-[12px] text-ink-700">{data.teacher.name}</span>
            <button onClick={messageTeacher} className="ml-1 inline-flex items-center gap-1 text-[11px] text-ink-500 hover:text-ink-900">
              <MessageSquare size={12} /> 私信
            </button>
          </div>
        ) : null}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_400px]">
        {/* 左：说明 + 我的提交 */}
        <div className="space-y-5">
          <section className="card p-5">
            <h2 className="mb-2 text-[14px] font-semibold text-ink-900">作业说明</h2>
            <p className="whitespace-pre-wrap text-[13px] leading-7 text-ink-600">{task.description || '老师没有填写额外说明。'}</p>
          </section>

          {submission ? (
            <section className="card p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-[14px] font-semibold text-ink-900">我的提交</h2>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-ink-400">当前 v{submission.current_version}</span>
                  {submission.versions?.length > 1 ? (
                    <button onClick={() => setShowHistory((v) => !v)} className="inline-flex items-center gap-1 text-[11px] text-ink-500 hover:text-ink-900">
                      <History size={12} /> {showHistory ? '收起' : `历史版本 (${submission.versions.length})`}
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-ink-400">
                <span>提交时间 {fmtTime(submission.submitted_at)}</span>
                {submission.is_late ? <Badge tone="outline">逾期提交</Badge> : null}
                {submission.viewed_at ? <span>已阅 {fmtTime(submission.viewed_at)}</span> : null}
              </div>

              {submission.current?.note ? (
                <div className="mb-3 rounded-lg bg-ink-50 px-3 py-2">
                  <p className="text-[11px] font-medium text-ink-400">备注</p>
                  <p className="mt-0.5 whitespace-pre-wrap text-[12.5px] leading-6 text-ink-700">{submission.current.note}</p>
                </div>
              ) : null}

              <FileList files={submission.current?.files || []} onPreview={setPreview} />

              {submission.return_reason ? (
                <div className="mt-4 flex gap-2 rounded-lg border border-ink-900 bg-ink-50 px-3 py-2.5">
                  <AlertCircle size={15} className="mt-0.5 shrink-0 text-ink-900" />
                  <div>
                    <p className="text-[12px] font-medium text-ink-900">老师打回，需要重新提交</p>
                    <p className="mt-0.5 text-[12px] leading-6 text-ink-700">{submission.return_reason}</p>
                  </div>
                </div>
              ) : null}

              {submission.status === 'graded' ? (
                <div className="mt-4 rounded-lg border border-ink-200 bg-white px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={15} className="text-ink-900" />
                    <p className="text-[12px] font-medium text-ink-900">
                      已批改 {submission.grade ? `· 得分 ${submission.grade}` : ''}
                    </p>
                    <span className="text-[11px] text-ink-400">{fmtTime(submission.graded_at)}</span>
                  </div>
                  {submission.comment ? <p className="mt-1.5 whitespace-pre-wrap text-[12.5px] leading-6 text-ink-700">{submission.comment}</p> : null}
                </div>
              ) : null}

              {showHistory ? (
                <div className="mt-4 space-y-2 border-t border-ink-100 pt-3">
                  {submission.versions.map((v) => (
                    <div key={v.id} className="rounded-lg border border-ink-100 px-3 py-2">
                      <div className="flex items-center justify-between">
                        <p className="text-[12px] font-medium text-ink-800">
                          v{v.version_no} {v.version_no === submission.current_version ? <span className="ml-1 text-[10px] text-ink-400">当前</span> : null}
                        </p>
                        <span className="text-[11px] text-ink-400">{fmtTime(v.created_at)}</span>
                      </div>
                      {v.note ? <p className="mt-1 line-clamp-2 text-[11.5px] text-ink-500">{v.note}</p> : null}
                    </div>
                  ))}
                </div>
              ) : null}
            </section>
          ) : null}
        </div>

        {/* 右：提交区 */}
        <div className="space-y-4">
          <section className={cn('card p-5', locked && 'bg-ink-50/60')}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-ink-900">
                {submission ? (permission.allowed ? '重新提交' : '提交已锁定') : '提交作业'}
              </h2>
              {locked ? <Lock size={15} className="text-ink-400" /> : <Upload size={15} className="text-ink-400" />}
            </div>

            {locked ? (
              <div className="rounded-lg border border-ink-200 bg-white px-3 py-4 text-center">
                <p className="text-[12.5px] font-medium text-ink-800">{permission.reason}</p>
                <p className="mt-1 text-[11.5px] leading-6 text-ink-500">
                  已阅 / 已批改 / 已逾期后不可修改。如确有特殊情况，请通过「私信」联系老师说明。
                </p>
              </div>
            ) : (
              <>
                {submission && permission.mode === 'update' ? (
                  <p className="mb-3 rounded-lg bg-ink-50 px-3 py-2 text-[11.5px] leading-6 text-ink-500">
                    已提交过 v{submission.current_version}，再次提交会生成新版本，旧版本仍会保留可追溯。
                  </p>
                ) : null}
                {permission.late ? (
                  <p className="mb-3 rounded-lg border border-ink-300 px-3 py-2 text-[11.5px] text-ink-700">当前已过截止时间，本次提交会标记为「逾期」。</p>
                ) : null}

                <Uploader
                  taskId={task.id}
                  allowedTypes={String(task.allowed_types).split(',')}
                  maxSizeMB={Number(task.max_size_mb)}
                  onUploaded={(file) => setFiles((prev) => [...prev, file])}
                  hint="视频支持分片上传与断点续传"
                />

                {files.length && submission ? (
                  <p className="mt-2 text-[11px] text-ink-400">重新提交将替换当前版本的附件（历史版本仍保留）。</p>
                ) : null}

                <Field className="mt-4" label={`备注${task.note_required ? '（必填）' : '（选填）'}`}>
                  <Textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={1000}
                    placeholder="补充说明，例如：包含哪几个文件、实验环境等"
                  />
                </Field>

                <Button className="mt-3 w-full" size="lg" loading={submitting} onClick={submit} disabled={!files.length}>
                  <Send size={15} /> {submission ? '提交新版本' : '提交作业'}
                </Button>
                <p className="mt-2 text-center text-[11px] text-ink-400">
                  截止时间由服务端判定，提交后状态变为「已提交」，老师查阅后变为「已阅」
                </p>
              </>
            )}
          </section>

          <section className="card p-4">
            <h3 className="mb-2 text-[13px] font-semibold text-ink-900">状态说明</h3>
            <ul className="space-y-1.5 text-[11.5px] leading-5 text-ink-500">
              <li>· 已提交：等待老师查阅，截止前可更新（留版本）</li>
              <li>· 已阅：老师已打开/下载，锁定等待批改</li>
              <li>· 已打回：解锁，必须重新提交</li>
              <li>· 已批改 / 已展示：完成，锁定</li>
            </ul>
          </section>
        </div>
      </div>

      {preview ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/60 p-4" onClick={() => setPreview(null)}>
          <img src={`/api/files/${preview.id}?inline=1`} alt={preview.name} className="max-h-[86vh] max-w-full rounded-lg object-contain" />
        </div>
      ) : null}
    </div>
  );
}
