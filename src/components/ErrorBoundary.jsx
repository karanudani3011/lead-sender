import { Component } from 'react';
import { Link } from 'react-router-dom';

export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Page render failed:', error, info);
  }

  render() {
    if (this.state.error) {
      return <section className="card section-card route-error" role="alert">
        <h1 className="section-title">Something went wrong on this page</h1>
        <p className="error-text">{this.state.error.message || 'An unexpected error occurred.'}</p>
        <div className="toolbar">
          <button className="btn btn-primary" onClick={() => window.location.reload()}>Reload page</button>
          {this.props.showOverview && <Link className="btn" to="/">Go to Overview</Link>}
        </div>
      </section>;
    }
    return this.props.children;
  }
}
