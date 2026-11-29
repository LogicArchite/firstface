import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-ink-50 px-6 text-center">
      <p className="text-[64px] font-semibold leading-none tracking-tighter text-ink-900">404</p>
      <p className="mt-3 text-sm text-ink-500">页面不存在，或你没有访问权限</p>
      <Link to="/" className="mt-6 inline-flex items-center gap-1.5 rounded-lg border border-ink-300 bg-white px-4 py-2 text-sm text-ink-800 hover:border-ink-900">
        <ArrowLeft size={15} /> 返回首页
      </Link>
    </div>
  );
}
