import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, Paperclip, Plus, X } from 'lucide-react';
import { api, fmtTime, humanSize, uploadFile } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { Avatar, Button, Empty, Input, Loading, Spinner, cn, toast } from './ui.jsx';

/** 私信：会话列表 + 消息流（学生/老师共用） */
export function ChatPanel() {
  const { user } = useAuth();
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [attachments, setAttachments] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [showContacts, setShowContacts] = useState(false);
  const bottomRef = useRef(null);
  const fileRef = useRef(null);

  const loadList = async () => {
    const data = await api('/messages/conversations');
    setConversations(data.conversations || []);
    return data.conversations || [];
  };

  const loadDetail = async (id) => {
    const data = await api(`/messages/${id}`);
    setDetail(data);
    setActiveId(id);
    setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, unread: 0 } : c)));
  };

  useEffect(() => {
    (async () => {
      try {
        const list = await loadList();
        if (list.length) await loadDetail(list[0].id);
      } catch (err) {
        toast.error(err.message);
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [detail]);

  useEffect(() => {
    if (!activeId) return undefined;
    const timer = setInterval(async () => {
      try {
        const data = await api(`/messages/${activeId}`);
        setDetail((prev) => (prev && data.messages.length !== prev.messages.length ? data : prev));
      } catch {
        /* ignore */
      }
    }, 8000);
    return () => clearInterval(timer);
  }, [activeId]);

  const openContacts = async () => {
    const data = await api('/messages/contacts');
    setContacts(data.contacts || []);
    setShowContacts(true);
  };

  const startWith = async (peerId) => {
    const data = await api('/messages/conversations', { method: 'POST', body: { peerId } });
    setShowContacts(false);
    await loadList();
    await loadDetail(data.id);
  };

  const send = async () => {
    if (!text.trim() && !attachments.length) return;
    const peerId = detail?.peer?.id;
    if (!peerId) return;
    setSending(true);
    try {
      await api('/messages', {
        method: 'POST',
        body: { toUserId: peerId, body: text.trim() || '（附件）', files: attachments.map((f) => f.id) },
      });
      setText('');
      setAttachments([]);
      await loadList();
      await loadDetail(detail.conversation.id);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSending(false);
    }
  };

  const attach = async (fileList) => {
    for (const file of Array.from(fileList || [])) {
      if (file.size > 20 * 1024 * 1024) {
        toast.error('附件不能超过 20MB');
        continue;
      }
      try {
        const uploaded = await uploadFile(file, {});
        setAttachments((prev) => [...prev, uploaded]);
      } catch (err) {
        toast.error(err.message);
      }
    }
  };

  if (loading) return <Loading />;

  return (
    <div className="grid h-[calc(100vh-13rem)] min-h-[440px] grid-cols-1 overflow-hidden rounded-xl border border-ink-200 bg-white md:grid-cols-[260px_1fr]">
      <div className="flex min-h-0 flex-col border-b border-ink-200 md:border-b-0 md:border-r">
        <div className="flex items-center justify-between border-b border-ink-100 px-3 py-2.5">
          <span className="text-[13px] font-medium text-ink-900">会话</span>
          <button onClick={openContacts} className="inline-flex items-center gap-1 text-[11px] text-ink-500 hover:text-ink-900">
            <Plus size={12} /> 新会话
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {conversations.length === 0 ? (
            <Empty icon={MessageSquare} title="还没有会话" description="点击右上角「新会话」联系你的老师" className="py-10" />
          ) : (
            conversations.map((conv) => (
              <button
                key={conv.id}
                onClick={() => loadDetail(conv.id)}
                className={cn(
                  'flex w-full items-start gap-2.5 border-b border-ink-100 px-3 py-3 text-left transition hover:bg-ink-50',
                  activeId === conv.id && 'bg-ink-50',
                )}
              >
                <Avatar name={conv.peerName} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-[13px] font-medium text-ink-900">{conv.peerName}</span>
                    <span className="shrink-0 text-[10px] text-ink-400">{String(conv.lastMessageAt || '').slice(5, 16)}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-[11.5px] text-ink-500">{conv.lastMessage || '暂无消息'}</span>
                </span>
                {conv.unread ? (
                  <span className="mt-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-ink-900 px-1 text-[10px] text-white">
                    {conv.unread}
                  </span>
                ) : null}
              </button>
            ))
          )}
        </div>
      </div>

      <div className="flex min-h-0 flex-col">
        {detail ? (
          <>
            <div className="flex items-center gap-2.5 border-b border-ink-100 px-4 py-2.5">
              <Avatar name={detail.peer?.name} size={30} />
              <div>
                <p className="text-[13px] font-medium text-ink-900">{detail.peer?.name}</p>
                <p className="text-[11px] text-ink-400">
                  {detail.peer?.role === 'teacher' ? '任课老师' : `学生 ${detail.peer?.student_no || ''}`}
                </p>
              </div>
            </div>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-ink-50/50 px-4 py-4">
              {detail.messages.length === 0 ? (
                <p className="py-10 text-center text-[12px] text-ink-400">还没有消息，发送第一条吧</p>
              ) : (
                detail.messages.map((msg) => {
                  const mine = Number(msg.sender_id) === Number(user.id);
                  return (
                    <div key={msg.id} className={cn('flex gap-2', mine ? 'justify-end' : 'justify-start')}>
                      {!mine ? <Avatar name={detail.peer?.name} size={26} /> : null}
                      <div className={cn('max-w-[76%]', mine && 'text-right')}>
                        <div
                          className={cn(
                            'inline-block whitespace-pre-wrap break-words rounded-xl px-3 py-2 text-left text-[13px] leading-6',
                            mine ? 'bg-ink-900 text-white' : 'border border-ink-200 bg-white text-ink-800',
                          )}
                        >
                          {msg.body}
                          {msg.files?.length ? (
                            <div className="mt-1.5 space-y-1">
                              {msg.files.map((f) => (
                                <a
                                  key={f.id}
                                  href={`/api/files/${f.id}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className={cn(
                                    'flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[11px]',
                                    mine ? 'bg-white/15 text-white' : 'bg-ink-50 text-ink-700',
                                  )}
                                >
                                  <Paperclip size={11} /> {f.name} · {humanSize(f.size)}
                                </a>
                              ))}
                            </div>
                          ) : null}
                        </div>
                        <p className="mt-1 text-[10px] text-ink-400">{fmtTime(msg.created_at)}</p>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            <div className="border-t border-ink-100 p-3">
              {attachments.length ? (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {attachments.map((f) => (
                    <span key={f.id} className="inline-flex items-center gap-1 rounded-md border border-ink-200 bg-white px-2 py-1 text-[11px] text-ink-600">
                      {f.name}
                      <button onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== f.id))} className="text-ink-400 hover:text-ink-900">
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}
              <div className="flex items-end gap-2">
                <button onClick={() => fileRef.current?.click()} className="mb-1 text-ink-400 hover:text-ink-900" title="添加附件（说明原因可附截图）">
                  <Paperclip size={17} />
                </button>
                <input ref={fileRef} type="file" className="hidden" multiple onChange={(e) => { attach(e.target.files); e.target.value = ''; }} />
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      send();
                    }
                  }}
                  rows={1}
                  placeholder="输入消息，Enter 发送，Shift+Enter 换行"
                  className="field max-h-28 min-h-[38px] flex-1 resize-none py-2"
                />
                <Button size="sm" onClick={send} loading={sending} className="mb-0.5">
                  <Send size={14} /> 发送
                </Button>
              </div>
            </div>
          </>
        ) : (
          <Empty icon={MessageSquare} title="选择一个会话" description="或点击「新会话」向你的老师/学生发起对话" />
        )}
      </div>

      {showContacts ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/30 p-4" onClick={() => setShowContacts(false)}>
          <div className="w-full max-w-md overflow-hidden rounded-xl border border-ink-200 bg-white shadow-card" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3">
              <p className="text-[13px] font-medium text-ink-900">发起新会话</p>
              <button onClick={() => setShowContacts(false)} className="text-ink-400 hover:text-ink-900">
                <X size={15} />
              </button>
            </div>
            <div className="max-h-[360px] overflow-y-auto">
              {contacts.length === 0 ? (
                <p className="px-4 py-8 text-center text-[12px] text-ink-400">暂无可联系的人</p>
              ) : (
                contacts.map((c) => (
                  <button
                    key={`${c.id}-${c.course_name}`}
                    onClick={() => startWith(c.id)}
                    className="flex w-full items-center gap-2.5 border-b border-ink-100 px-4 py-2.5 text-left hover:bg-ink-50"
                  >
                    <Avatar name={c.name} size={28} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] text-ink-900">{c.name}</span>
                      <span className="block truncate text-[11px] text-ink-400">{c.course_name}{c.student_no ? ` · ${c.student_no}` : ''}</span>
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
