import React from "react";

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("ErrorBoundary caught:", error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-background p-4">
          <div className="max-w-lg w-full space-y-4">
            <div className="text-center space-y-2">
              <h1 className="text-xl font-bold text-foreground">
                Something went wrong
              </h1>
              <p className="text-sm text-muted-foreground">
                The page crashed. Try refreshing, or contact an administrator.
              </p>
            </div>
            <div className="rounded-md border border-destructive/30 bg-destructive/5 p-4">
              <p className="text-xs font-mono text-destructive break-all">
                {this.state.error?.message || "Unknown error"}
              </p>
            </div>
            <div className="flex gap-2 justify-center">
              <button
                className="px-4 py-2 rounded-md bg-primary text-primary-foreground text-sm font-medium"
                onClick={() => window.location.reload()}
              >
                Refresh Page
              </button>
              <button
                className="px-4 py-2 rounded-md border border-border text-sm font-medium"
                onClick={() => this.setState({ hasError: false, error: null })}
              >
                Try Again
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
