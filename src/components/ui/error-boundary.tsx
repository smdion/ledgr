"use client";

import { Component, type ReactNode } from "react";

type Props = {
  children: ReactNode;
  fallback?: ReactNode;
  /** After an error, a change to any of these (by identity) renders the children again. */
  resetKeys?: readonly unknown[];
};

type State = {
  hasError: boolean;
};

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidUpdate(previous: Props) {
    const before = previous.resetKeys ?? [];
    const now = this.props.resetKeys ?? [];
    const changed =
      before.length !== now.length ||
      now.some((key, index) => !Object.is(key, before[index]));
    if (this.state.hasError && changed) this.setState({ hasError: false });
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;

      return (
        <div className="bg-surface-primary rounded-lg border border-red-200 p-4 shadow-sm">
          <p className="text-sm text-red-600">Something went wrong.</p>
          <button
            onClick={() => this.setState({ hasError: false })}
            className="mt-2 text-xs text-blue-600 hover:text-blue-800"
          >
            Try again
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
