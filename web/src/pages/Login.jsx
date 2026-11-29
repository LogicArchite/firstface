import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, GraduationCap, Lock, ShieldCheck, User2, RefreshCw, BookOpen, CalendarCheck, CheckCircle2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { homeFor, useAuth } from '../lib/auth.jsx';
import { Button, Field, Input, cn, toast } from '../components/ui.jsx';

const ROLE_CARDS = [
  {
    role: 'teacher',
    title: '我是老师',
    desc: '发布收集任务、生成二维码、查阅与批改作业',
    icon: GraduationCap,
  },
  {
    role: 'student',
    title: '我是学生',
    desc: '查看课程作业、上传文件、按版本重交',
    icon: BookOpen,
  },
];

function Captcha({ value, onChange, onRefresh, image }) {
  return (
    <div className="flex gap-2">
      <Input
        className="flex-1"
        placeholder="图形验证码"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={4}
        autoComplete="off"
      />
      <button
        type="button"
        onClick={onRefresh}
        title="点击刷新验证码"
        className="group relative h-10 w-[120px] shrink-0 overflow-hidden rounded-lg border border-ink-200 bg-ink-50"
      >
        {image ? (
          <img src={image} alt="验证码" className="h-full w-full object-cover" />
        ) : (
          <RefreshCw size={15} className="mx-auto animate-spin text-ink-400" />
        )}
      </button>
    </div>
  );
}

export default function Login() {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const [role, setRole] = useState(null);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [captchaCode, setCaptchaCode] = useState('');
  const [captcha, setCaptcha] = useState({ id: '', image: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const loadCaptcha = async () => {
    try {
      const data = await api('/auth/captcha');
      setCaptcha(data);
      setCaptchaCode('');
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    loadCaptcha();
  }, []);

  useEffect(() => {
    if (user) navigate(homeFor(user.role), { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const account = await login({ identifier, password, role, captchaId: captcha.id, captchaCode });
      toast.success(`欢迎回来，${account.name}`);
      navigate(homeFor(account.role), { replace: true });
    } catch (err) {
      setError(err.message);
      loadCaptcha();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-white">
      {/* 左侧品牌区 */}
      <div className="relative hidden w-[46%] flex-col justify-between bg-ink-950 px-12 py-10 text-white lg:flex">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-ink-950">
            <CalendarCheck size={17} />
          </span>
          <span className="text-[13px] font-medium tracking-wide">作业提交系统</span>
        </div>

        <div className="max-w-md">
          <h1 className="text-[34px] font-semibold leading-[1.25] tracking-tight">
            作业收得清楚，
            <br />
            交得明白。
          </h1>
          <p className="mt-4 text-[13px] leading-7 text-ink-400">
            老师发起一次收集，学生扫码即交；文件按版本留档，已阅、批改、打回、展示全程可追溯。
          </p>
          <div className="mt-8 space-y-3">
            {[
              '扫码收集，已收 / 应交一目了然',
              '原文件按版本留档，随时可追溯',
              '已阅与批改分开，状态不含糊',
            ].map((text) => (
              <div key={text} className="flex items-center gap-2.5 text-[13px] text-ink-300">
                <CheckCircle2 size={15} className="text-white" />
                {text}
              </div>
            ))}
          </div>
        </div>

        <p className="text-[11px] text-ink-500">© {new Date().getFullYear()} 作业提交系统 · 课程作业收集与批改</p>
      </div>

      {/* 右侧表单区 */}
      <div className="flex flex-1 flex-col">
        <div className="flex items-center justify-between px-6 py-5 lg:px-10">
          <div className="flex items-center gap-2 lg:hidden">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-ink-900 text-white">
              <CalendarCheck size={15} />
            </span>
            <span className="text-[13px] font-medium">作业提交系统</span>
          </div>
          <div className="ml-auto text-[12px] text-ink-400">
            没有账号？
            <Link to="/register" className="ml-1 font-medium text-ink-900 underline-offset-4 hover:underline">
              注册
            </Link>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center px-6 pb-16">
          <div className="w-full max-w-[380px]">
            {!role ? (
              <div className="animate-fade-in">
                <h2 className="text-[24px] font-semibold tracking-tight text-ink-900">选择你的身份</h2>
                <p className="mt-1.5 text-[13px] text-ink-500">身份与账号类型强校验，选错将无法登录</p>

                <div className="mt-7 grid gap-3">
                  {ROLE_CARDS.map((card) => (
                    <button
                      key={card.role}
                      onClick={() => setRole(card.role)}
                      className="group flex w-full items-center gap-4 rounded-xl border border-ink-200 bg-white p-4 text-left transition hover:border-ink-900 hover:shadow-card"
                    >
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-ink-200 bg-ink-50 text-ink-700 transition group-hover:border-ink-900 group-hover:bg-ink-900 group-hover:text-white">
                        <card.icon size={19} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-semibold text-ink-900">{card.title}</span>
                        <span className="mt-0.5 block text-[12px] leading-5 text-ink-500">{card.desc}</span>
                      </span>
                      <ArrowRight size={16} className="text-ink-300 transition group-hover:translate-x-0.5 group-hover:text-ink-900" />
                    </button>
                  ))}
                </div>

                <div className="mt-8 flex items-center gap-3 text-[11px] text-ink-400">
                  <span className="h-px flex-1 bg-ink-200" />
                  管理员请走专用入口
                  <span className="h-px flex-1 bg-ink-200" />
                </div>
                <Link
                  to="/login"
                  onClick={(e) => {
                    e.preventDefault();
                    setRole('admin');
                  }}
                  className="mt-3 flex items-center justify-center gap-1.5 text-[12px] text-ink-500 transition hover:text-ink-900"
                >
                  <ShieldCheck size={13} /> 管理员登录
                </Link>
              </div>
            ) : (
              <form onSubmit={submit} className="animate-fade-in">
                <button
                  type="button"
                  onClick={() => {
                    setRole(null);
                    setError('');
                  }}
                  className="mb-6 inline-flex items-center gap-1 text-[12px] text-ink-500 hover:text-ink-900"
                >
                  <ArrowLeft size={13} /> 切换身份
                </button>

                <h2 className="text-[24px] font-semibold tracking-tight text-ink-900">
                  {role === 'teacher' ? '老师登录' : role === 'student' ? '学生登录' : '管理员登录'}
                </h2>
                <p className="mt-1.5 text-[13px] text-ink-500">
                  {role === 'admin' ? '仅限管理员账号，操作将记录审计日志' : '使用邮箱或手机号登录'}
                </p>

                <div className="mt-7 space-y-4">
                  <Field label={role === 'admin' ? '管理员账号' : '邮箱 / 手机号'}>
                    <Input
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder={role === 'admin' ? 'admin@hw.local' : 'you@school.edu 或 138xxxxxxxx'}
                      autoComplete="username"
                      autoFocus
                    />
                  </Field>
                  <Field label="密码">
                    <Input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="请输入密码"
                      autoComplete="current-password"
                    />
                  </Field>
                  <Field label="验证码">
                    <Captcha value={captchaCode} onChange={setCaptchaCode} onRefresh={loadCaptcha} image={captcha.image} />
                  </Field>
                </div>

                {error ? (
                  <div className="mt-4 rounded-lg border border-ink-900 bg-ink-50 px-3 py-2 text-[12px] text-ink-900">{error}</div>
                ) : null}

                <Button type="submit" className="mt-5 w-full" size="lg" loading={loading}>
                  登录
                </Button>

                <p className="mt-4 text-center text-[11px] leading-5 text-ink-400">
                  忘记密码请联系管理员重置 · 连续输错 5 次将锁定 15 分钟
                </p>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
