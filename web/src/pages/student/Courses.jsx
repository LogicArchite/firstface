import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, BookOpen, Clock, MessageSquare, Users } from 'lucide-react';
import { api, timeLeft } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { Avatar, Badge, ContextMenu, Empty, Loading, PageHeader, cn, toast } from '../../components/ui.jsx';

export default function StudentCourses() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api('/student/courses')
      .then((data) => setCourses(data.courses || []))
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, []);

  const messageTeacher = async (teacherId) => {
    try {
      await api('/messages/conversations', { method: 'POST', body: { peerId: teacherId } });
      navigate('/student/messages');
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (loading) return <Loading />;

  return (
    <div>
      <PageHeader
        title={`你好，${user.name}`}
        description="这里是你本学期选修的课程，点击课程查看老师发起的作业收集任务"
      />

      {courses.length === 0 ? (
        <div className="card">
          <Empty
            icon={BookOpen}
            title="还没有课程"
            description="请联系管理员将你加入课程班级，或等待老师分配"
          />
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {courses.map((course) => (
            <Link
              key={course.id}
              to={`/student/courses/${course.id}`}
              className="group card flex flex-col p-5 transition hover:border-ink-900 hover:shadow-card"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-ink-400">{course.code}</p>
                  <h3 className="mt-1 truncate text-[16px] font-semibold tracking-tight text-ink-900">{course.name}</h3>
                  <p className="mt-1 text-[12px] text-ink-400">
                    {course.subject || '课程'} · {course.term || '本学期'}
                  </p>
                </div>
                {course.pendingCount > 0 ? (
                  <Badge tone="dark">{course.pendingCount} 项待交</Badge>
                ) : course.taskActive > 0 ? (
                  <Badge tone="default">{course.taskActive} 进行中</Badge>
                ) : null}
              </div>

              <div className="mt-4 flex items-center gap-2">
                {course.teachers?.length ? (
                  <ContextMenu
                    items={course.teachers.map((t) => ({
                      label: `私信 ${t.name}`,
                      icon: <MessageSquare size={13} />,
                      onClick: () => messageTeacher(t.id),
                    }))}
                  >
                    <span className="flex items-center gap-2">
                      <span className="flex -space-x-1.5">
                        {course.teachers.slice(0, 3).map((t) => (
                          <Avatar key={t.id} name={t.name} size={26} className="ring-2 ring-white" />
                        ))}
                      </span>
                      <span className="text-[12px] text-ink-500">{course.teachers.map((t) => t.name).join('、')}</span>
                    </span>
                  </ContextMenu>
                ) : (
                  <span className="text-[12px] text-ink-400">暂未分配老师</span>
                )}
                <span className="ml-auto text-[11px] text-ink-300">右键头像可私信</span>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-ink-100 pt-3">
                <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-500">
                  <Users size={13} /> {course.taskTotal} 个任务
                </span>
                <span className="inline-flex items-center gap-1 text-[12px] font-medium text-ink-700 transition group-hover:gap-1.5 group-hover:text-ink-900">
                  进入课程 <ArrowRight size={13} />
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
