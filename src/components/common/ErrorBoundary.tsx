import { Component, type ReactNode } from 'react'

type ErrorBoundaryProps = {
  children: ReactNode
  fallback: (reset: () => void) => ReactNode
  /** Jika nilai ini berubah (Object.is), boundary dicoba render ulang. */
  resetKey?: unknown
}

type ErrorBoundaryState = { hasError: boolean }

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  componentDidUpdate(previousProps: ErrorBoundaryProps) {
    if (this.state.hasError && !Object.is(previousProps.resetKey, this.props.resetKey)) {
      this.setState({ hasError: false })
    }
  }

  reset = () => {
    this.setState({ hasError: false })
  }

  render() {
    return this.state.hasError ? this.props.fallback(this.reset) : this.props.children
  }
}