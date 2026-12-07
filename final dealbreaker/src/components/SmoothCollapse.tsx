import type { ReactNode } from 'react';

interface SmoothCollapseProps {
  isOpen: boolean;
  children: ReactNode;
  id?: string;
}

export function SmoothCollapse({ isOpen, children, id }: SmoothCollapseProps) {
  return (
    <div
      id={id}
      className="dealbreaker-collapse"
      data-open={isOpen ? 'true' : 'false'}
      aria-hidden={!isOpen}
    >
      <div className={isOpen ? '' : 'pointer-events-none select-none'}>
        {children}
      </div>
    </div>
  );
}
