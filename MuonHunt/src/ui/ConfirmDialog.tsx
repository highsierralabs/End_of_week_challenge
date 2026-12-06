// A small question that must be answered before going on. Focus starts on the safe answer.
import type { JSX } from 'preact';
import { useRef } from 'preact/hooks';
import { useFocusTrap } from './focus';

export function ConfirmDialog(props: {
  title: string;
  body: string;
  confirm: string;
  cancel: string;
  onConfirm: () => void;
  onCancel: () => void;
}): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  // where focus goes when the question is put away is the owner's business (it can be the "Take the tour" button
  // of a dialog that has already closed): the opener kept across the handoff, or the screen's heading
  useFocusTrap(box, { initial: '[data-safe]', restore: false });
  return (
    <div class="modal-wrap" onClick={(e) => { if (e.target === e.currentTarget) props.onCancel(); }}>
      <div class="modal panel confirm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title"
        aria-describedby="confirm-body" ref={box} tabIndex={-1}>
        <h2 id="confirm-title">{props.title}</h2>
        <p id="confirm-body">{props.body}</p>
        <div class="confirm-actions">
          <button type="button" class="btn primary" data-safe onClick={props.onCancel}>{props.cancel}</button>
          <button type="button" class="btn" onClick={props.onConfirm}>{props.confirm}</button>
        </div>
      </div>
    </div>
  );
}
