import React from 'react';
import { ChatPanel } from '../../components/Chat.jsx';
import { PageHeader } from '../../components/ui.jsx';

export default function StudentMessages() {
  return (
    <div>
      <PageHeader title="私信" description="与任课老师沟通，可附截图说明无法按时提交的原因" />
      <ChatPanel />
    </div>
  );
}
