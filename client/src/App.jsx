import React, { useEffect } from 'react';
import { useAuthStore } from './store/authStore';
import AppRoutes from './app/routes';

function App() {
  const { fetchMe, token } = useAuthStore();

  useEffect(() => {
    if (token) {
      fetchMe();
    }
  }, [token, fetchMe]);

  return <AppRoutes />;
}

export default App;
