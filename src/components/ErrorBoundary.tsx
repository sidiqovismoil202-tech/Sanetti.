import React from 'react';
import { RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    let msg = "Ilovada kutilmagan xatolik yuz berdi.";
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed?.error) msg = parsed.error;
    } catch {
      if (error.message) msg = error.message;
    }
    return { hasError: true, message: msg };
  }

  componentDidCatch(error: Error) {
    console.error('UI ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAF9F7] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E4E2DD] rounded-xl p-8 text-center">
            <h1 className="text-xl font-semibold text-[#18181B] mb-2">
              Xatolik yuz berdi
            </h1>
            <p className="text-sm text-[#52525B] mb-6 leading-relaxed break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#18181B] text-white text-sm font-medium rounded-lg hover:bg-[#27272A] transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Sahifani yangilash
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
