import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';
import App from './App';
import { ConfirmHost } from './components/ConfirmDialog';
import { AuthProvider } from './context/AuthContext';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: (count, err) => count < 1 && ![401, 403, 404].includes(err?.response?.status),
    },
  },
});

// Every save already shows its own error message (the mutations' onError), so a failed save
// that a button awaited isn't also an "uncaught" error in the console.
window.addEventListener('unhandledrejection', (e) => {
  if (e.reason?.isAxiosError) e.preventDefault();
});

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <App />
          <ConfirmHost />
          <Toaster position="bottom-right" toastOptions={{ duration: 3000, style: { fontSize: '14px', background: 'var(--color-white)', color: 'var(--color-slate-800)', border: '1px solid var(--color-slate-200)' } }} />
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
