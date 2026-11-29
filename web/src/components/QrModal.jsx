import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Maximize2, Minimize2, RefreshCw, ShieldOff } from 'lucide-react';
import { api, fmtTime } from '../lib/api.js';
import { Badge, Button, Field, Input, Loading, Modal, Select, cn, toast } from './ui.jsx';

/** 二维码投屏弹窗：生成 / 刷新 / 作废 / 全屏 */
export default function QrModal({ open, task, onClose }) {
  const [qr, setQr] = useState(null);
  const [loading, setLoading] = useState(false);
  const [full, setFull] = useState(false);
  const [ttl, setTtl] = useState('120');
  const [maxSubmits, setMaxSubmits] = useState('0');
  const [copied, setCopied] = useState(false);

  const generate = async () => {
    setLoading(true);
    try {
      const data = await api(`/teacher/tasks/${task.id}/qr`, {
        method: 'POST',
        body: { ttlMinutes: Number(ttl), maxSubmits: Number(maxSubmits) },
      });
      setQr(data);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && task) {
      setQr(null);
      setFull(false);
      generate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, task?.id]);

  const revoke = async () => {
    if (!qr) return;
    try {
      await api(`/teacher/tokens/${qr.id}/revoke`, { method: 'POST', body: {} });
      toast.success('旧二维码已作废');
      await generate();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(qr.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error('复制失败，请手动选择链接');
    }
  };

  if (!open) return null;

  if (full) {
    return (
      <div className="fixed inset-0 z-[80] flex flex-col items-center justify-center bg-white p-6">
        <button onClick={() => setFull(false)} className="absolute right-5 top-5 inline-flex items-center gap-1 text-[12px] text-ink-500 hover:text-ink-900">
          <Minimize2 size={14} /> 退出全屏
        </button>
        <p className="mb-1 text-[13px] text-ink-400">{task?.course_name || ''}</p>
        <h2 className="mb-6 text-center text-[26px] font-semibold tracking-tight text-ink-900">{task?.title}</h2>
        {qr ? (
          <>
            <img src={qr.image} alt="收集二维码" className="w-[min(60vw,420px)] rounded-xl border border-ink-200" />
            <p className="mt-6 text-[14px] text-ink-500">微信扫一扫，或在手机浏览器打开</p>
            <p className="mt-1 font-mono text-[12px] text-ink-400">{qr.url}</p>
          </>
        ) : (
          <Loading text="正在生成二维码…" />
        )}
      </div>
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="扫码收集二维码"
      description={`${task?.course_name || ''} · ${task?.title || ''}`}
      width="max-w-3xl"
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            关闭
          </Button>
          <Button variant="outline" size="sm" onClick={revoke} disabled={!qr}>
            <ShieldOff size={14} /> 作废旧码并刷新
          </Button>
          <Button size="sm" onClick={() => setFull(true)} disabled={!qr}>
            <Maximize2 size={14} /> 全屏投屏
          </Button>
        </>
      }
    >
      <div className="grid gap-6 sm:grid-cols-[auto_1fr]">
        <div className="mx-auto">
          {qr ? (
            <img src={qr.image} alt="二维码" className="h-[240px] w-[240px] rounded-lg border border-ink-200" />
          ) : (
            <div className="flex h-[240px] w-[240px] items-center justify-center rounded-lg border border-ink-200 bg-ink-50">
              <RefreshCw size={20} className="animate-spin text-ink-300" />
            </div>
          )}
          <p className="mt-2 text-center text-[11px] text-ink-400">学生用微信扫码进入提交页</p>
        </div>

        <div className="space-y-4">
          {qr ? (
            <>
              <div className="rounded-lg border border-ink-200 bg-ink-50 px-3 py-2.5">
                <p className="text-[11px] text-ink-400">提交链接</p>
                <p className="mt-1 break-all font-mono text-[11.5px] leading-5 text-ink-700">{qr.url}</p>
                <div className="mt-2 flex gap-2">
                  <Button variant="outline" size="sm" onClick={copy}>
                    {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? '已复制' : '复制链接'}
                  </Button>
                  <a href={qr.url} target="_blank" rel="noreferrer">
                    <Button variant="ghost" size="sm">
                      <ExternalLink size={13} /> 预览提交页
                    </Button>
                  </a>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 text-[12px]">
                <div className="rounded-lg border border-ink-200 px-3 py-2">
                  <p className="text-[11px] text-ink-400">有效期至</p>
                  <p className="mt-0.5 font-medium text-ink-900">{fmtTime(qr.expiresAt)}</p>
                </div>
                <div className="rounded-lg border border-ink-200 px-3 py-2">
                  <p className="text-[11px] text-ink-400">单码提交上限</p>
                  <p className="mt-0.5 font-medium text-ink-900">{Number(qr.maxSubmits) > 0 ? `${qr.maxSubmits} 份` : '不限'}</p>
                </div>
              </div>
            </>
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <Field label="有效期">
              <Select value={ttl} onChange={(e) => setTtl(e.target.value)}>
                <option value="10">10 分钟（课堂现场）</option>
                <option value="30">30 分钟</option>
                <option value="120">2 小时</option>
                <option value="1440">1 天</option>
                <option value="10080">7 天</option>
              </Select>
            </Field>
            <Field label="提交上限（防外传）">
              <Input type="number" min="0" value={maxSubmits} onChange={(e) => setMaxSubmits(e.target.value)} />
            </Field>
          </div>
          <Button variant="outline" size="sm" loading={loading} onClick={generate}>
            <RefreshCw size={13} /> 重新生成
          </Button>
          <div className="rounded-lg bg-ink-50 px-3 py-2 text-[11px] leading-5 text-ink-500">
            安全说明：链接内含一次性令牌，过期自动失效；可在「已收/应交」里核对名单，仅本班学生在白名单内可提交。
            学生需通过「学号 + 姓名」校验身份，防止代交。
          </div>
        </div>
      </div>
    </Modal>
  );
}
