import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import Home from './pages/Home';
import Stories from './pages/Stories';
import StoryDetails from './pages/StoryDetails';
import CreateStory from './pages/CreateStory';
import CreateCharacter from './pages/CreateCharacter';
import StorySession from './pages/StorySession';
import Leaderboard from './pages/Leaderboard';
import Profile from './pages/Profile';
import FAQ from './pages/FAQ';
import Terms from './pages/Terms';

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/stories" element={<Stories />} />
          <Route path="/stories/new" element={<CreateStory />} />
          <Route path="/stories/:id" element={<StoryDetails />} />
          <Route path="/stories/:id/create-character" element={<CreateCharacter />} />
          <Route path="/stories/:id/session" element={<StorySession />} />
          <Route path="/leaderboard" element={<Leaderboard />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/faq" element={<FAQ />} />
          <Route path="/terms" element={<Terms />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
