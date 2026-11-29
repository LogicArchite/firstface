import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, homeFor, useAuth } from './lib/auth.jsx';
import { AppLayout } from './components/Layout.jsx';
import { Loading } from './components/ui.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import H5Submit from './pages/H5Submit.jsx';
import NotFound from './pages/NotFound.jsx';
import AdminDashboard from './pages/admin/Dashboard.jsx';
import AdminUsers from './pages/admin/Users.jsx';
import AdminCourses from './pages/admin/Courses.jsx';
import AdminLogs from './pages/admin/Logs.jsx';
import TeacherDashboard from './pages/teacher/Dashboard.jsx';
import TeacherTasks from './pages/teacher/Tasks.jsx';
import TeacherTaskDetail from './pages/teacher/TaskDetail.jsx';
import TeacherMessages from './pages/teacher/Messages.jsx';
import StudentCourses from './pages/student/Courses.jsx';
import StudentCourseDetail from './pages/student/CourseDetail.jsx';
import StudentTask from './pages/student/Task.jsx';
import StudentSubmissions from './pages/student/Submissions.jsx';
import StudentMessages from './pages/student/Messages.jsx';

function Boot() {
  const { loading, user } = useAuth();
  const location = useLocation();
  if (loading) return <Loading text="正在确认登录状态…" />;
  if (location.pathname === '/' || location.pathname === '/login') {
    return <Navigate to={user ? homeFor(user.role) : '/login'} replace />;
  }
  return null;
}

function RequireAuth({ roles, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loading text="正在确认登录状态…" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;
  return <AppLayout>{children}</AppLayout>;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/h5/submit/:token" element={<H5Submit />} />

          <Route path="/admin" element={<RequireAuth roles={['admin']}><AdminDashboard /></RequireAuth>} />
          <Route path="/admin/users" element={<RequireAuth roles={['admin']}><AdminUsers /></RequireAuth>} />
          <Route path="/admin/courses" element={<RequireAuth roles={['admin']}><AdminCourses /></RequireAuth>} />
          <Route path="/admin/logs" element={<RequireAuth roles={['admin']}><AdminLogs /></RequireAuth>} />

          <Route path="/teacher" element={<RequireAuth roles={['teacher']}><TeacherDashboard /></RequireAuth>} />
          <Route path="/teacher/tasks" element={<RequireAuth roles={['teacher']}><TeacherTasks /></RequireAuth>} />
          <Route path="/teacher/tasks/:id" element={<RequireAuth roles={['teacher']}><TeacherTaskDetail /></RequireAuth>} />
          <Route path="/teacher/messages" element={<RequireAuth roles={['teacher']}><TeacherMessages /></RequireAuth>} />

          <Route path="/student" element={<RequireAuth roles={['student']}><StudentCourses /></RequireAuth>} />
          <Route path="/student/courses/:id" element={<RequireAuth roles={['student']}><StudentCourseDetail /></RequireAuth>} />
          <Route path="/student/tasks/:id" element={<RequireAuth roles={['student']}><StudentTask /></RequireAuth>} />
          <Route path="/student/submissions" element={<RequireAuth roles={['student']}><StudentSubmissions /></RequireAuth>} />
          <Route path="/student/messages" element={<RequireAuth roles={['student']}><StudentMessages /></RequireAuth>} />

          <Route path="/" element={<Boot />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
