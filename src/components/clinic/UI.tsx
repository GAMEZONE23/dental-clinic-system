import type { ReactNode } from 'react'
import { ShieldCheck, ArrowRight, X, type LucideProps } from 'lucide-react'
export function Badge({ children, tone = 'green' }: { children: ReactNode; tone?: string }) {
  return <span className={`badge ${tone}`}>{children}</span>
}
export function Tooth({ size = 24, strokeWidth = 1.7, ...props }: LucideProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M12 4C9 4 8 2 5 3 1 5 3 10 4.5 13c1 2.5 1 8 3 8s2-7 4.5-7 2.5 7 4.5 7 2-5.5 3-8C21 10 23 5 19 3c-3-1-4 1-7 1Z" />
      <path d="M10 4c1 1 2 2 4 2" />
    </svg>
  )
}
export function IconBox({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`icon-box ${className}`}>{children}</div>
}
export function ToothArt() {
  return (
    <div className="tooth-art" aria-hidden="true">
      <div className="orbit orbit-one" />
      <div className="orbit orbit-two" />
      <span className="art-spark a">✦</span>
      <span className="art-spark b">+</span>
      <span className="art-spark c">+</span>
      <svg viewBox="0 0 220 240">
        <defs>
          <linearGradient id="tooth" x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#fff" />
            <stop offset=".5" stopColor="#e8f3ed" />
            <stop offset="1" stopColor="#a4c7b6" />
          </linearGradient>
          <filter id="shadow">
            <feDropShadow dx="0" dy="12" stdDeviation="10" floodColor="#062c26" floodOpacity=".3" />
          </filter>
        </defs>
        <path
          d="M110 45C88 45 77 25 52 39 23 56 32 95 46 125c12 26 7 71 25 77 18 6 22-56 39-56s21 62 39 56c18-6 13-51 25-77 14-30 23-69-6-86-25-14-36 6-58 6Z"
          fill="url(#tooth)"
          filter="url(#shadow)"
        />
        <path
          d="M65 54c-16 8-16 26-12 40"
          fill="none"
          stroke="white"
          strokeWidth="9"
          strokeLinecap="round"
          opacity=".8"
        />
        <path
          d="M94 44c7 8 15 13 30 13"
          fill="none"
          stroke="#b6d1c1"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>
      <div className="art-pill">
        <ShieldCheck size={15} /> A little care. A brighter smile.
      </div>
    </div>
  )
}
export function SectionTitle({
  title,
  action,
  onClick,
}: {
  title: string
  action?: string
  onClick?: () => void
}) {
  return (
    <div className="section-title">
      <h2>{title}</h2>
      {action && (
        <button className="text-link" onClick={onClick}>
          {action}
          <ArrowRight size={15} />
        </button>
      )}
    </div>
  )
}
export function Modal({
  title,
  children,
  close,
}: {
  title: string
  children: ReactNode
  close: () => void
}) {
  return (
    <div className="modal-backdrop" onMouseDown={close}>
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="section-title">
          <h2>{title}</h2>
          <button className="icon-button" aria-label="Close dialog" onClick={close}>
            <X size={20} />
          </button>
        </div>
        {children}
      </section>
    </div>
  )
}
