import React, { Component, ErrorInfo, ReactNode } from 'react';
import { IconAlertTriangle as AlertTriangle } from '@tabler/icons-react';

interface Props {
  children?: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false
  };

  private lastPathname: string = typeof window !== 'undefined' ? window.location.pathname : '';

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidMount() {
    window.addEventListener('popstate', this.handleRouteReset);
  }

  public componentWillUnmount() {
    window.removeEventListener('popstate', this.handleRouteReset);
  }

  private handleRouteReset = () => {
    if (this.state.hasError) {
      this.setState({ hasError: false, error: undefined });
    }
  };

  public componentDidUpdate() {
    if (this.state.hasError && typeof window !== 'undefined' && window.location.pathname !== this.lastPathname) {
      this.lastPathname = window.location.pathname;
      this.setState({ hasError: false, error: undefined });
    }
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-900 p-4">
          <div className="max-w-md w-full bg-white rounded-2xl shadow-sm border border-slate-200 p-8 text-center space-y-6">
            <div className="w-16 h-16 bg-red-50 text-red-500 rounded-full flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-8 h-8" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight mb-2 text-slate-900">Something went wrong</h1>
              <p className="text-sm text-slate-500 mb-4">
                An unexpected error occurred. Our team has been notified.
              </p>
              <div className="bg-slate-50 p-4 rounded-lg text-left text-xs font-mono text-slate-600 overflow-x-auto">
                {this.state.error?.message || 'Unknown Error'}
              </div>
            </div>
            <div className="pt-4 flex flex-col sm:flex-row items-center gap-3">
              <button
                onClick={() => {
                  this.setState({ hasError: false, error: undefined });
                  window.location.href = '/dashboard';
                }}
                className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors w-full cursor-pointer"
              >
                Go to Dashboard
              </button>
              <button
                onClick={() => window.location.reload()}
                className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors w-full cursor-pointer"
              >
                Reload Page
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
