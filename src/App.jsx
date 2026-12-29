import { Analytics } from "@vercel/analytics/react"
import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import { ThemeProvider } from './context/ThemeContext';
import { PageTitle, SkipLink } from './components/A11y';
import ErrorBoundary from './components/ErrorBoundary';
import { LogoBar } from './components/HomeLogo';
import Feedback from './components/Feedback';
import { startErrorReporting } from './lib/errorReport';
import { whenIdle } from './lib/cache';

startErrorReporting();

// Every page is its own download, so the first visit only loads the page it opens.
// (Home stays in the main file: it's what most visitors land on.)
import Home from './pages/Home';
const Torah = lazy(() => import('./pages/Torah'));
const Neviim = lazy(() => import('./pages/Neviim'));
const Ketuvim = lazy(() => import('./pages/Ketuvim'));
const BookPage = lazy(() => import('./pages/BookPage'));
const Quiz = lazy(() => import('./pages/Quiz'));
const Summaries = lazy(() => import('./pages/Summaries'));
const Notes = lazy(() => import('./pages/Notes'));
const SharedNote = lazy(() => import('./pages/SharedNote'));
const CommunityNote = lazy(() => import('./pages/CommunityNote'));
const Search = lazy(() => import('./pages/Search'));
const Login = lazy(() => import('./pages/Login'));
const Suggest = lazy(() => import('./pages/Suggest'));
const Privacy = lazy(() => import('./pages/Privacy'));
const Schools = lazy(() => import('./pages/Schools'));
const Join = lazy(() => import('./pages/Join'));
const MyClasses = lazy(() => import('./pages/MyClasses'));
const Teach = lazy(() => import('./pages/Teach'));
const TeachClass = lazy(() => import('./pages/TeachClass'));
const TeachLibrary = lazy(() => import('./pages/TeachLibrary'));
const TeachSetEditor = lazy(() => import('./pages/TeachSetEditor'));
const TeachLessons = lazy(() => import('./pages/TeachLessons'));
const TeachLessonEditor = lazy(() => import('./pages/TeachLessonEditor'));
const TeachLessonBoard = lazy(() => import('./pages/TeachLessonBoard'));
const TeachWorksheetMaker = lazy(() => import('./pages/TeachWorksheetMaker'));
const TeachReport = lazy(() => import('./pages/TeachReport'));
const Tests = lazy(() => import('./pages/Tests'));
const TestRun = lazy(() => import('./pages/TestRun'));
const TestPrint = lazy(() => import('./pages/TestPrint'));
const QuizPrint = lazy(() => import('./pages/QuizPrint'));
const TeachPrint = lazy(() => import('./pages/TeachPrint'));
const TeachWorksheet = lazy(() => import('./pages/TeachWorksheet'));
const TeachLive = lazy(() => import('./pages/TeachLive'));
const LivePlay = lazy(() => import('./pages/LivePlay'));
const Account = lazy(() => import('./pages/Account'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const Games = lazy(() => import('./pages/Games'));
const GameShem = lazy(() => import('./pages/GameShem'));
const GameDegalim = lazy(() => import('./pages/GameDegalim'));
const GameTehom = lazy(() => import('./pages/GameTehom'));
const GameSefer = lazy(() => import('./pages/GameSefer'));

// Lazy-loaded so Leaflet + the places dataset only download when the map is opened.
const MapPage = lazy(() => import('./pages/MapPage'));
// Admin-only content editor; lazy so visitors never download it.
const Admin = lazy(() => import('./pages/Admin'));


// A share link is the key to a private note, so visit statistics never see it.
const hideShareLinks = (event) => ({ ...event, url: event.url.replace(/\/shared\/.*$/, '/shared') });

// Once the first page is up, quietly download the pages people go to next so
// clicking through feels instant.
whenIdle(() => {
  import('./pages/BookPage');
  import('./pages/Torah');
  import('./pages/Quiz');
});

export default function App() {
  return (
    <>
      <ThemeProvider>
      <LanguageProvider>
      <AuthProvider>
        <BrowserRouter>
          <SkipLink />
          <PageTitle />
          <LogoBar />
          <main id="main-content" tabIndex={-1}>
          <ErrorBoundary>
          <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/torah" element={<Torah />} />
            <Route path="/neviim" element={<Neviim />} />
            <Route path="/ketuvim" element={<Ketuvim />} />
            <Route path="/book/:bookId/parasha/:parashaId" element={<BookPage />} />
            <Route path="/book/:bookId/:chapter?/:verse?/:source?" element={<BookPage />} />
            <Route path="/quiz" element={<Quiz />} />
            <Route path="/quiz/print" element={<QuizPrint />} />
            <Route path="/tests" element={<Tests />} />
            <Route path="/tests/custom/:setId" element={<TestRun />} />
            <Route path="/tests/custom/:setId/print" element={<TestPrint />} />
            <Route path="/tests/exam/print" element={<QuizPrint exam />} />
            <Route path="/tests/:slug" element={<TestRun />} />
            <Route path="/tests/:slug/print" element={<TestPrint />} />
            <Route path="/summaries" element={<Summaries />} />
            <Route path="/notes" element={<Notes />} />
            <Route path="/shared/note/:noteId" element={<SharedNote />} />
            <Route path="/shared/:token" element={<SharedNote />} />
            <Route path="/community/:id" element={<CommunityNote />} />
            <Route path="/search" element={<Search />} />
            <Route
              path="/map"
              element={
                <Suspense fallback={<div style={{ padding: 24 }}>Loading map…</div>}>
                  <MapPage />
                </Suspense>
              }
            />
            <Route path="/games" element={<Games />} />
            <Route path="/games/shem" element={<GameShem />} />
            <Route path="/games/degalim" element={<GameDegalim />} />
            <Route path="/games/tehom" element={<GameTehom />} />
            <Route path="/games/sefer" element={<GameSefer />} />
            <Route path="/login" element={<Login />} />
            <Route path="/suggest" element={<Suggest />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/schools" element={<Schools />} />
            <Route path="/join" element={<Join />} />
            <Route path="/my-classes" element={<MyClasses />} />
            <Route path="/teach" element={<Teach />} />
            <Route path="/teach/library" element={<TeachLibrary />} />
            <Route path="/teach/library/:setId" element={<TeachSetEditor />} />
            <Route path="/teach/lessons" element={<TeachLessons />} />
            <Route path="/teach/lessons/:lessonId" element={<TeachLessonEditor />} />
            <Route path="/teach/lessons/:lessonId/board" element={<TeachLessonBoard />} />
            <Route path="/teach/lessons/:lessonId/sheet" element={<TeachLessonBoard sheet />} />
            <Route path="/teach/worksheets" element={<TeachWorksheetMaker />} />
            <Route path="/teach/:classId" element={<TeachClass />} />
            <Route path="/teach/:classId/report/:studentId" element={<TeachReport />} />
            <Route path="/teach/:classId/print" element={<TeachPrint />} />
            <Route path="/teach/:classId/worksheet/:assignmentId" element={<TeachWorksheet />} />
            <Route path="/teach/:classId/live" element={<TeachLive />} />
            <Route path="/live/:gameId" element={<LivePlay />} />
            <Route path="/account" element={<Account />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route
              path="/admin"
              element={
                <Suspense fallback={<div style={{ padding: 24 }}>Loading…</div>}>
                  <Admin />
                </Suspense>
              }
            />
          </Routes>
          </Suspense>
          </ErrorBoundary>
          </main>
          <Feedback />
        </BrowserRouter>
      </AuthProvider>
      </LanguageProvider>
      </ThemeProvider>

      <Analytics beforeSend={hideShareLinks} />
    </>
  );
}
