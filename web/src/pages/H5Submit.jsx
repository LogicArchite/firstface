import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, Lock, Smartphone, UploadCloud, UserCheck } from 'lucide-react';
import { api, fmtTime, humanSize } from '../lib/api.js';
import { Uploader, FileList } from '../components/Uploader.jsx';
import { Badge, Button, Field, Input, Loading, Textarea, cn, toast } from '../components/ui.jsx';

const TYPE_LABEL = { file: '文件', image: '图片', video: '视频' };

export default function H5Submit() {
  const token = window.location.pathname.split('/').filter(Boolean).pop();
  const [state, setState] = useState('loading'); // loading | invalid | identify | ready | done
  const [message, setMessage] = useState('');
  const [task, setTask] = useState(null);
  const [teacherName, setTeacherName] = useState('');
  const [ticket, setTicket] = useState('');
  const [student, setStudent] = useState(null);
  const [studentNo, setStudentNo] = useState('');
  const [name, setName] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [files, setFiles] = useState([]);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [existing, setExisting] = useState(null);
  const [result, setResult] = useState(null);
  const topRef = useRef(null);

  useEffect(() => {
    (async () => {
      try {
        const data = await api(`/h5/${token}`);
        setTask(data.task);
        setTeacherName(data.teacherName);
        setState('identify');
      } catch (err) {
        setMessage(err.message || '二维码无效');
        setState('invalid');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const verify = async () => {
    setVerifying(true);
    try {
      const data = await api(`/h5/${token}/verify`, { method: 'POST', body: { studentNo, name } });
      setTicket(data.ticket);
      setStudent(data.student);
      setTask(data.task);
      await api(`/h5/${token}/status`, { method: 'POST', body: { ticket: data.ticket } })
        .then((res) => setExisting(res.submission))
        .catch(() => {});
      setState('ready');
      toast.success(`身份确认成功，${data.student.name}`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setVerifying(false);
    }
  };

  const submit = async () => {
    if (!files.length) return toast.error('请先上传文件');
    if (task.noteRequired && !note.trim()) return toast.error('本作业要求填写备注');
    setSubmitting(true);
    try {
      const res = await api(`/h5/${token}/submit`, {
        method: 'POST',
        body: { ticket, files: files.map((f) => f.id), note },
      });
      setResult(res);
      setState('done');
      topRef.current?.scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (state === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink-50">
        <Loading text="正在打开提交页面…" />
      </div>
    );
  }

  if (state === 'invalid') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink-50 px-6">
        <div className="w-full max-w-sm rounded-2xl border border-ink-200 bg-white px-6 py-10 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-ink-200 bg-ink-50">
            <AlertCircle size={20} className="text-ink-700" />
          </div>
          <h1 className="text-[16px] font-semibold text-ink-900">无法打开提交页面</h1>
          <p className="mt-2 text-[13px] leading-6 text-ink-500">{message}</p>
          <p className="mt-4 text-[11.5px] leading-5 text-ink-400">请联系任课老师重新生成二维码</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-ink-50 pb-28">
      <header className="sticky top-0 z-20 border-b border-ink-200 bg-white/90 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-lg items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-ink-900 text-white">
            <Smartphone size={14} />
          </span>
          <div className="leading-tight">
            <p className="text-[12.5px] font-medium text-ink-900">作业提交</p>
            <p className="text-[10.5px] text-ink-400">{task?.courseName} · {teacherName}</p>
          </div>
          <Badge tone="outline" className="ml-auto">
            扫码提交
          </Badge>
        </div>
      </header>

      <div ref={topRef} className="mx-auto max-w-lg space-y-3 px-4 py-4">
        <section className="rounded-2xl border border-ink-200 bg-white p-4">
          <h1 className="text-[16px] font-semibold leading-6 text-ink-900">{task?.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-ink-500">
            <span className="inline-flex items-center gap-1">
              <Clock size={11} /> {task?.deadline ? `截止 ${fmtTime(task.deadline)}` : '不限截止'}
            </span>
            {task?.deadlinePassed ? <Badge tone="dark">已过截止</Badge> : null}
            <span>允许 {task?.allowedTypes?.map((t) => TYPE_LABEL[t]).join('/')}</span>
            <span>≤ {task?.maxSizeMB}MB</span>
            <span>{task?.noteRequired ? '备注必填' : '备注选填'}</span>
          </div>
          {task?.description ? (
            <p className="mt-3 whitespace-pre-wrap border-t border-ink-100 pt-3 text-[12.5px] leading-6 text-ink-600">{task.description}</p>
          ) : null}
        </section>

        {state === 'identify' ? (
          <section className="rounded-2xl border border-ink-200 bg-white p-4">
            <div className="mb-3 flex items-center gap-2">
              <UserCheck size={15} className="text-ink-500" />
              <h2 className="text-[13.5px] font-semibold text-ink-900">确认你的身份</h2>
            </div>
            <p className="-mt-1 mb-3 text-[11.5px] leading-5 text-ink-500">
              为防止冒名提交，请填写本人学号与姓名，需与老师名单一致。
            </p>
            <div className="space-y-3">
              <Field label="学号" required>
                <Input value={studentNo} onChange={(e) => setStudentNo(e.target.value)} placeholder="如 2023001" inputMode="numeric" maxLength={32} />
              </Field>
              <Field label="姓名" required>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="本人真实姓名" maxLength={32} />
              </Field>
              <Button size="lg" className="w-full" loading={verifying} onClick={verify} disabled={!studentNo.trim() || !name.trim()}>
                确认身份
              </Button>
            </div>
          </section>
        ) : null}

        {state === 'ready' ? (
          <>
            <section className="rounded-2xl border border-ink-200 bg-white p-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-ink-900 text-[13px] font-medium text-white">
                  {String(student?.name || '').slice(0, 1)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium text-ink-900">{student?.name}</p>
                  <p className="text-[11px] text-ink-400">
                    {student?.studentNo} {student?.className ? `· ${student.className}` : ''}
                  </p>
                </div>
                <Badge tone="default">已确认</Badge>
              </div>
              {existing ? (
                <div className="mt-3 rounded-lg bg-ink-50 px-3 py-2 text-[11.5px] leading-5 text-ink-600">
                  你已在 {fmtTime(existing.submittedAt)} 提交过 v{existing.version}（{existing.status?.label}
                  {existing.isLate ? '，逾期' : ''}）。再次提交会生成新版本。
                </div>
              ) : null}
            </section>

            <section className="rounded-2xl border border-ink-200 bg-white p-4">
              <div className="mb-3 flex items-center gap-2">
                <UploadCloud size={15} className="text-ink-500" />
                <h2 className="text-[13.5px] font-semibold text-ink-900">上传作业</h2>
              </div>
              <Uploader
                taskId={task.id}
                ticket={ticket}
                allowedTypes={task.allowedTypes}
                maxSizeMB={task.maxSizeMB}
                onUploaded={(file) => setFiles((prev) => [...prev, file])}
                hint="视频会自动分片上传，弱网可续传"
              />
              <Field className="mt-3" label={`备注${task.noteRequired ? '（必填）' : '（选填）'}`}>
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="例如：已包含实验报告和截图" maxLength={1000} />
              </Field>
            </section>
          </>
        ) : null}

        {state === 'done' && result ? (
          <section className="rounded-2xl border border-ink-200 bg-white px-5 py-8 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-ink-900 text-white">
              <CheckCircle2 size={22} />
            </div>
            <h2 className="text-[16px] font-semibold text-ink-900">提交成功</h2>
            <p className="mt-1.5 text-[12.5px] text-ink-500">
              {result.message} · {student?.name} {student?.studentNo}
            </p>
            <p className="mt-1 text-[11.5px] text-ink-400">老师查阅后状态会变为「已阅」，被打回需重新提交</p>
            <Button variant="outline" size="sm" className="mt-5" onClick={() => window.location.reload()}>
              再交一次 / 修改
            </Button>
          </section>
        ) : null}
      </div>

      {state === 'ready' ? (
        <div className="fixed bottom-0 left-0 right-0 border-t border-ink-200 bg-white/95 px-4 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-lg items-center gap-3">
            <div className="min-w-0 flex-1 text-[11px] text-ink-400">
              {files.length ? `${files.length} 个文件 · ${humanSize(files.reduce((s, f) => s + Number(f.size || 0), 0))}` : '尚未选择文件'}
            </div>
            <Button size="lg" loading={submitting} onClick={submit} disabled={!files.length} className="min-w-[132px]">
              提交作业
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
