type FlowMarkProps = {
  className?: string;
  label?: string;
};

export function FlowMark({ className, label }: FlowMarkProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 32 32"
      role={label ? "img" : undefined}
      aria-hidden={label ? undefined : true}
      xmlns="http://www.w3.org/2000/svg"
    >
      {label && <title>{label}</title>}
      <path d="M5 25V8l11 12L27 8v17" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="5" cy="8" r="3.25" fill="currentColor"/>
      <circle cx="16" cy="20" r="3.25" fill="currentColor"/>
      <circle cx="27" cy="8" r="3.25" fill="currentColor"/>
    </svg>
  );
}
