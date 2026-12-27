import React, { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public override state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public override componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('[ErrorBoundary] Caught render error:', error, errorInfo);
  }

  private handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  public override render(): ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b1220] p-6 text-slate-100 select-none"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#0b1220',
            color: '#f1f5f9',
            padding: 24,
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-white/15 bg-slate-900 p-6 text-center shadow-2xl"
            style={{
              width: '100%',
              maxWidth: 448,
              borderRadius: 16,
              backgroundColor: '#0f172a',
              border: '1px solid rgba(255,255,255,0.16)',
              padding: 24,
              textAlign: 'center',
            }}
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-red-500/10 text-red-400 border border-red-500/20">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-6 w-6"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </div>
            <h2 className="mt-4 font-display text-xl font-bold tracking-wide text-white uppercase">
              Dashboard Notice
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              {this.state.error?.message || 'A transient rendering issue occurred.'}
            </p>
            <div className="mt-6 flex justify-center">
              <button
                type="button"
                onClick={this.handleRetry}
                className="rounded-lg bg-red-600 px-5 py-2.5 font-display text-xs font-bold uppercase tracking-wider text-white shadow-lg transition-colors hover:bg-red-500 active:scale-95"
              >
                Resume
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
