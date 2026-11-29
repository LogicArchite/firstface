import React from 'react';
import { ChatPanel } from '../../components/Chat.jsx';
import { PageHeader } from '../../components/ui.jsx';

export default function TeacherMessages() {
  return (
    <div>
      <PageHeader title="私信" description="学生说明情况的地方，可直接在此回复" />
      <ChatPanel />
    </div>
  );
}
