import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, Home, RefreshCw, RotateCcw } from 'lucide-react';
import { clearAllCaches } from '../utils/cacheManager';

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface BoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, BoundaryState> {
  state: BoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('CampusLedger AppErrorBoundary caught error:', error, info);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleClearCacheAndReload = async () => {
    await clearAllCaches();
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
          <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-sm">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h1 className="mt-4 font-display text-lg font-bold text-slate-900">
              Something went wrong
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              CampusLedger encountered an unexpected error. Your saved data remains safe in browser storage.
            </p>
            {this.state.errorMessage && (
              <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-600 break-words">
                {this.state.errorMessage}
              </p>
            )}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 whitespace-nowrap shrink-0"
              >
                <RefreshCw className="h-4 w-4" />
                Reload Page
              </button>
              <button
                type="button"
                onClick={this.handleClearCacheAndReload}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-4 w-4" />
                Refresh Cache
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

interface SectionErrorBoundaryProps {
  sectionName: string;
  onGoHome?: () => void;
  children: ReactNode;
}

export class SectionErrorBoundary extends Component<
  SectionErrorBoundaryProps,
  BoundaryState
> {
  state: BoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Failed to load this page section.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(
      `CampusLedger SectionErrorBoundary (${this.props.sectionName}):`,
      error,
      info
    );
  }

  private isChunkLoadError(): boolean {
    return /loading chunk|dynamically imported module|importing a module script failed|failed to fetch|unable to preload css/i.test(
      this.state.errorMessage
    );
  }

  handleRetry = () => {
    if (this.isChunkLoadError()) {
      window.location.reload();
      return;
    }
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (this.state.hasError) {
      const isChunkError = this.isChunkLoadError();

      return (
        <div className="rounded-2xl border border-rose-200 bg-white p-8 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <h2 className="mt-3 font-display text-base font-bold text-slate-900">
            Unable to load {this.props.sectionName}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
            {isChunkError
              ? 'Network connection hiccup while loading this section page. Click Retry to load it cleanly.'
              : this.state.errorMessage}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={this.handleRetry}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Section
            </button>
            {this.props.onGoHome && (
              <button
                type="button"
                onClick={() => {
                  this.handleRetry();
                  this.props.onGoHome?.();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Home className="h-3.5 w-3.5" />
                Back to Overview
              </button>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
