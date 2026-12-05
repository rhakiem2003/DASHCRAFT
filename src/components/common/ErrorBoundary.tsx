import { Component, type ReactNode } from 'react'

type ErrorBoundaryProps = {
  children: ReactNode
  fallback: (reset: () => void) => ReactNode
  /** Jika nilai ini berubah (Object.is), boundary dicoba render ulang. */
  resetKey?: unknown
}

type ErrorBoundaryState = { hasError: boolean; resetKey: unknown }

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, resetKey: this.props.resetKey }

  static getDerivedStateFromError(): Partial<ErrorBoundaryState> {
    return { hasError: true }
  }

  static getDerivedStateFromProps(
    props: ErrorBoundaryProps,
    state: ErrorBoundaryState,
  ): Partial<ErrorBoundaryState> | null {
    if (Object.is(props.resetKey, state.resetKey)) return null
    return { hasError: false, resetKey: props.resetKey }
  }

  reset = () => {
    this.setState({ hasError: false })
  }

  render() {
    return this.state.hasError ? this.props.fallback(this.reset) : this.props.children
  }
}