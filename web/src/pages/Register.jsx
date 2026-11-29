import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, BookOpen, GraduationCap } from 'lucide-react';
import { api } from '../lib/api.js';
import { Button, Field, Input, cn, toast } from '../components/ui.jsx';

export default function Register() {
  const navigate = useNavigate();
  const [role, setRole] = useState('student');
  const [form, setForm] = useState({ name: '', email: '', phone: '', studentNo: '', password: '' });
  const [captchaCode, setCaptchaCode] = useState('');
  const [captcha, setCaptcha] = useState({ id: '', image: '' });
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  const loadCaptcha = async () => {
    const data = await api('/auth/captcha');
    setCaptcha(data);
    setCaptchaCode('');
  };

  useEffect(() => {
    loadCaptcha();
  }, []);

  const set = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api('/auth/register', {
        method: 'POST',
        body: { ...form, role, captchaId: captcha.id, captchaCode },
      });
      setDone(true);
      toast.success('注册成功，等待管理员审核');
    } catch (err) {
      setError(err.message);
      loadCaptcha();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink-50 px-4 py-10">
      <div className="w-full max-w-[460px]">
        <Link to="/login" className="mb-5 inline-flex items-center gap-1 text-[12px] text-ink-500 hover:text-ink-900">
          <ArrowLeft size={13} /> 返回登录
        </Link>

        <div className="card p-6 sm:p-8">
          {done ? (
            <div className="py-6 text-center">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-ink-200 bg-ink-50">
                <GraduationCap size={20} className="text-ink-700" />
              </div>
              <h2 className="text-[18px] font-semibold text-ink-900">提交成功，等待审核</h2>
              <p className="mx-auto mt-2 max-w-[320px] text-[13px] leading-6 text-ink-500">
                管理员审核通过后你即可登录。审核结果会以站内通知的形式发出。
              </p>
              <Button variant="outline" className="mt-6" onClick={() => navigate('/login')}>
                去登录
              </Button>
            </div>
          ) : (
            <form onSubmit={submit}>
              <h2 className="text-[20px] font-semibold tracking-tight text-ink-900">注册账号</h2>
              <p className="mt-1 text-[13px] text-ink-500">注册后需管理员审核，通过后方可登录</p>

              <div className="mt-5 grid grid-cols-2 gap-2">
                {[
                  { value: 'student', label: '学生', icon: BookOpen },
                  { value: 'teacher', label: '老师', icon: GraduationCap },
                ].map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setRole(item.value)}
                    className={cn(
                      'flex items-center justify-center gap-2 rounded-lg border py-2.5 text-[13px] font-medium transition',
                      role === item.value
                        ? 'border-ink-900 bg-ink-900 text-white'
                        : 'border-ink-200 bg-white text-ink-600 hover:border-ink-300',
                    )}
                  >
                    <item.icon size={15} />
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="mt-4 space-y-3.5">
                <Field label="姓名" required>
                  <Input value={form.name} onChange={set('name')} placeholder="真实姓名，便于老师核对" maxLength={32} />
                </Field>
                {role === 'student' ? (
                  <Field label="学号" required hint="用于老师核对身份，防止冒名提交">
                    <Input value={form.studentNo} onChange={set('studentNo')} placeholder="例如 2023001" maxLength={32} />
                  </Field>
                ) : null}
                <Field label="邮箱">
                  <Input type="email" value={form.email} onChange={set('email')} placeholder="you@school.edu" />
                </Field>
                <Field label="手机号" hint="邮箱与手机号至少填写一项">
                  <Input value={form.phone} onChange={set('phone')} placeholder="11 位手机号" maxLength={11} />
                </Field>
                <Field label="密码" required hint="至少 8 位，同时包含字母和数字">
                  <Input type="password" value={form.password} onChange={set('password')} placeholder="设置登录密码" autoComplete="new-password" />
                </Field>
                <Field label="验证码" required>
                  <div className="flex gap-2">
                    <Input
                      className="flex-1"
                      value={captchaCode}
                      onChange={(e) => setCaptchaCode(e.target.value)}
                      maxLength={4}
                      autoComplete="off"
                    />
                    <button type="button" onClick={loadCaptcha} className="h-10 w-[120px] shrink-0 overflow-hidden rounded-lg border border-ink-200 bg-ink-50">
                      {captcha.image ? <img src={captcha.image} alt="验证码" className="h-full w-full object-cover" /> : null}
                    </button>
                  </div>
                </Field>
              </div>

              {error ? <div className="mt-4 rounded-lg border border-ink-900 bg-ink-50 px-3 py-2 text-[12px] text-ink-900">{error}</div> : null}

              <Button type="submit" size="lg" className="mt-5 w-full" loading={loading}>
                提交注册
              </Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
