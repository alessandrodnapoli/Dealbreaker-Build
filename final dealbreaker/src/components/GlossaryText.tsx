import { Fragment, useMemo } from 'react';
import { tokenizeGlossaryText } from '../data/financialGlossary';
import { useGlossary } from './GlossaryProvider';

interface GlossaryTextProps {
  text: string;
}

export function GlossaryText({ text }: GlossaryTextProps) {
  const { activeId, openEntry, closePopover } = useGlossary();
  const segments = useMemo(() => tokenizeGlossaryText(text), [text]);

  if (segments.length === 0) {
    return null;
  }

  return (
    <>
      {segments.map((seg, idx) => {
        if (!seg.entry) {
          return <Fragment key={idx}>{seg.text}</Fragment>;
        }
        const entry = seg.entry;
        const isOpen = activeId === entry.id;

        return (
          <span
            key={idx}
            role="button"
            tabIndex={0}
            aria-expanded={isOpen}
            aria-haspopup="dialog"
            title="Double-click (or tap on touch / press Enter) for definition"
            onDoubleClick={(e) => {
              e.stopPropagation();
              window.getSelection()?.removeAllRanges();
              if (isOpen) {
                closePopover();
              } else {
                openEntry(entry, e.currentTarget);
              }
            }}
            onPointerUp={(e) => {
              if (e.pointerType === 'touch') {
                e.stopPropagation();
                if (isOpen) {
                  closePopover();
                } else {
                  openEntry(entry, e.currentTarget);
                }
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                if (isOpen) {
                  closePopover();
                } else {
                  openEntry(entry, e.currentTarget);
                }
              }
            }}
            className={`border-b border-dotted transition-colors cursor-help focus-visible:outline-2 focus-visible:outline-[#2563EB] focus-visible:rounded-xs ${
              isOpen
                ? 'border-[#2563EB] bg-[#DBEAFE]/60 text-[#102A43]'
                : 'border-[#2563EB]/75 hover:border-[#2563EB] hover:bg-[#DBEAFE]/30'
            }`}
          >
            {seg.text}
          </span>
        );
      })}
    </>
  );
}
