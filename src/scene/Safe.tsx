import { Component, type ReactNode } from 'react'

/** If one model fails to load, the rest of the garden keeps going. */
export class Safe extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false }
  static getDerivedStateFromError() { return { broken: true } }
  render() { return this.state.broken ? null : this.props.children }
}
