import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('BriefReady UI error boundary caught:', error, info);
  }

  handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <main className="br-main" style={{ minHeight: '100vh', alignContent: 'center' }}>
          <section className="br-panel" role="alert">
            <h2>Something went wrong</h2>
            <p className="br-mute" style={{ marginTop: 8 }}>
              BriefReady ran into an unexpected display error. Your saved analyses are preserved.
            </p>
            <p className="br-err" style={{ marginTop: 8, wordBreak: 'break-word' }}>
              {this.state.message}
            </p>
            <div className="br-row">
              <button type="button" className="br-pri" onClick={this.handleReset}>
                Try again
              </button>
              <button type="button" onClick={() => window.location.reload()}>
                Reload page
              </button>
            </div>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}
