/** TTW-391: the decision buttons shared by the design and media queues (list rows and detail pages). */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  ModerationDecisionPanel,
  ModerationRowActions,
} from '@/components/moderation-decision-actions';
import { thumbnailFallbackSrc } from '@/lib/thumbnail-fallback';

const ok = () => jest.fn().mockResolvedValue(undefined);

describe('ModerationRowActions', () => {
  it('approves in one click and tells the page it is done', async () => {
    const onModerate = ok();
    const onDone = jest.fn();
    render(
      <ModerationRowActions
        status="PENDING"
        noun="design"
        onModerate={onModerate}
        onDone={onDone}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(onModerate).toHaveBeenCalledWith('APPROVED', undefined);
  });

  it('flags in one click', async () => {
    const onModerate = ok();
    render(<ModerationRowActions status="PENDING" noun="design" onModerate={onModerate} />);
    fireEvent.click(screen.getByRole('button', { name: 'Flag' }));
    await waitFor(() => expect(onModerate).toHaveBeenCalledWith('FLAGGED', undefined));
  });

  it('does not reject on the first click: it asks for a reason', () => {
    const onModerate = ok();
    render(<ModerationRowActions status="PENDING" noun="design" onModerate={onModerate} />);
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    expect(onModerate).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/rejection reason/i)).toBeInTheDocument();
  });

  it('keeps the rejection disabled until the reason has text (spaces do not count)', () => {
    render(<ModerationRowActions status="PENDING" noun="design" onModerate={ok()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    const confirm = screen.getByRole('button', { name: /confirm rejection/i });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/rejection reason/i), { target: { value: '   ' } });
    expect(confirm).toBeDisabled();
  });

  it('sends the trimmed reason as the notes when the rejection is confirmed', async () => {
    const onModerate = ok();
    const onDone = jest.fn();
    render(
      <ModerationRowActions
        status="FLAGGED"
        noun="media asset"
        onModerate={onModerate}
        onDone={onDone}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    fireEvent.change(screen.getByLabelText(/rejection reason/i), {
      target: { value: '  Prohibited logo  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: /confirm rejection/i }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(onModerate).toHaveBeenCalledWith('REJECTED', 'Prohibited logo');
  });

  it('cancels a rejection without calling the API', () => {
    const onModerate = ok();
    render(<ModerationRowActions status="PENDING" noun="design" onModerate={onModerate} />);
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onModerate).not.toHaveBeenCalled();
    expect(screen.queryByLabelText(/rejection reason/i)).not.toBeInTheDocument();
  });

  it('limits the reason to the 1000 characters the API accepts', () => {
    render(<ModerationRowActions status="PENDING" noun="design" onModerate={ok()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    expect(screen.getByLabelText(/rejection reason/i)).toHaveAttribute('maxlength', '1000');
  });

  it('shows an announced error when the API fails, and lets the admin try again', async () => {
    const onModerate = jest
      .fn()
      .mockRejectedValueOnce(new Error('Forbidden'))
      .mockResolvedValueOnce(undefined);
    const onDone = jest.fn();
    render(
      <ModerationRowActions
        status="PENDING"
        noun="design"
        onModerate={onModerate}
        onDone={onDone}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Forbidden');
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the reason on screen when a rejection fails', async () => {
    const onModerate = jest.fn().mockRejectedValue(new Error('Server error'));
    render(<ModerationRowActions status="PENDING" noun="design" onModerate={onModerate} />);
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    fireEvent.change(screen.getByLabelText(/rejection reason/i), { target: { value: 'Nudity' } });
    fireEvent.click(screen.getByRole('button', { name: /confirm rejection/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Server error');
    expect(screen.getByLabelText(/rejection reason/i)).toHaveValue('Nudity');
  });

  it('falls back to a generic message when the error has none', async () => {
    render(
      <ModerationRowActions
        status="PENDING"
        noun="design"
        onModerate={jest.fn().mockRejectedValue({})}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not update this design/i);
  });

  it('moves the keyboard to the reason when the rejection opens, and back to Reject on cancel', () => {
    render(<ModerationRowActions status="PENDING" noun="design" onModerate={ok()} />);
    const reject = screen.getByRole('button', { name: 'Reject' });
    fireEvent.click(reject);
    expect(screen.getByLabelText(/rejection reason/i)).toHaveFocus();
    expect(reject).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Reject' })).toHaveFocus();
  });

  it('drops an earlier error when the admin opens or cancels the rejection', async () => {
    render(
      <ModerationRowActions
        status="PENDING"
        noun="design"
        onModerate={jest.fn().mockRejectedValue(new Error('Forbidden'))}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('drops the error of a failed rejection when the admin cancels', async () => {
    render(
      <ModerationRowActions
        status="PENDING"
        noun="design"
        onModerate={jest.fn().mockRejectedValue(new Error('Server error'))}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    fireEvent.change(screen.getByLabelText(/rejection reason/i), { target: { value: 'Nudity' } });
    fireEvent.click(screen.getByRole('button', { name: /confirm rejection/i }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('offers the buttons that make sense for the current status', () => {
    const { rerender } = render(
      <ModerationRowActions status="APPROVED" noun="design" onModerate={ok()} />
    );
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeInTheDocument();
    rerender(<ModerationRowActions status="REJECTED" noun="design" onModerate={ok()} />);
    expect(screen.queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument();
  });
});

describe('ModerationDecisionPanel', () => {
  it('sends the optional notes with an approval', async () => {
    const onModerate = ok();
    render(
      <ModerationDecisionPanel
        status="PENDING"
        noun="design"
        initialNotes=""
        onModerate={onModerate}
      />
    );
    fireEvent.change(screen.getByLabelText(/^notes/i), { target: { value: ' looks fine ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(onModerate).toHaveBeenCalledWith('APPROVED', 'looks fine'));
    expect(await screen.findByText(/design approved/i)).toBeInTheDocument();
  });

  // TTW-391: on the detail page the notes box is also the rejection reason: one field, not two.
  const panel = (onModerate = ok(), initialNotes = '') =>
    render(
      <ModerationDecisionPanel
        status="PENDING"
        noun="design"
        initialNotes={initialNotes}
        onModerate={onModerate}
      />
    );
  const notesBox = () => screen.getByLabelText(/^notes/i);

  it('clears the stored notes when the admin empties the box before approving', async () => {
    const onModerate = ok();
    panel(onModerate, 'AI: contains a logo');
    fireEvent.change(notesBox(), { target: { value: '  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(onModerate).toHaveBeenCalledWith('APPROVED', null));
  });

  it('sends no notes at all when there were none and none were typed', async () => {
    const onModerate = ok();
    panel(onModerate);
    fireEvent.click(screen.getByRole('button', { name: 'Flag for review' }));
    await waitFor(() => expect(onModerate).toHaveBeenCalledWith('FLAGGED', undefined));
  });

  it('closes the reject confirmation when another decision is taken', async () => {
    panel();
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    expect(screen.getByRole('group', { name: /confirm rejection/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await screen.findByRole('status');
    expect(screen.queryByRole('group', { name: /confirm rejection/i })).not.toBeInTheDocument();
  });

  it('asks to confirm a rejection, and needs the notes box filled in', () => {
    const onModerate = ok();
    panel(onModerate);
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    expect(onModerate).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /confirm rejection/i })).toBeDisabled();
    expect(screen.getByText(/write the reason in the notes/i)).toBeInTheDocument();
    expect(screen.getAllByRole('textbox')).toHaveLength(1); // one field, not two
  });

  it('keeps the confirmation disabled while the notes hold only spaces', () => {
    panel();
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    fireEvent.change(notesBox(), { target: { value: '   ' } });
    expect(screen.getByRole('button', { name: /confirm rejection/i })).toBeDisabled();
  });

  it('rejects with the trimmed notes as the reason', async () => {
    const onModerate = ok();
    panel(onModerate);
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    fireEvent.change(notesBox(), { target: { value: '  Copyrighted  ' } });
    fireEvent.click(screen.getByRole('button', { name: /confirm rejection/i }));
    await waitFor(() => expect(onModerate).toHaveBeenCalledWith('REJECTED', 'Copyrighted'));
  });

  it('can reject with notes that were already there', async () => {
    const onModerate = ok();
    panel(onModerate, 'AI: contains a logo');
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    fireEvent.click(screen.getByRole('button', { name: /confirm rejection/i }));
    await waitFor(() => expect(onModerate).toHaveBeenCalledWith('REJECTED', 'AI: contains a logo'));
  });

  it('moves the keyboard to the notes box when a reason is missing, and back on cancel', () => {
    panel();
    const reject = screen.getByRole('button', { name: 'Reject' });
    fireEvent.click(reject);
    expect(notesBox()).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Reject' })).toHaveFocus();
  });

  it('shows the error of a failed rejection, keeps the notes, and puts it under the confirmation', async () => {
    panel(jest.fn().mockRejectedValue(new Error('Server error')));
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    fireEvent.change(notesBox(), { target: { value: 'Nudity' } });
    fireEvent.click(screen.getByRole('button', { name: /confirm rejection/i }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Server error');
    expect(notesBox()).toHaveValue('Nudity');
    expect(
      screen.getByRole('button', { name: /confirm rejection/i }).compareDocumentPosition(alert) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('drops the error of a failed rejection when the admin cancels in the panel', async () => {
    panel(jest.fn().mockRejectedValue(new Error('Server error')));
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    fireEvent.change(notesBox(), { target: { value: 'Nudity' } });
    fireEvent.click(screen.getByRole('button', { name: /confirm rejection/i }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('puts the keyboard on the confirmation once a rejection is done', async () => {
    panel();
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    fireEvent.change(notesBox(), { target: { value: 'Nudity' } });
    fireEvent.click(screen.getByRole('button', { name: /confirm rejection/i }));
    expect(await screen.findByRole('status')).toHaveFocus();
  });

  it('announces a success politely', async () => {
    render(
      <ModerationDecisionPanel status="PENDING" noun="design" initialNotes="" onModerate={ok()} />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByRole('status')).toHaveTextContent(/approved successfully/i);
  });

  it('shows an announced error when the API fails', async () => {
    render(
      <ModerationDecisionPanel
        status="PENDING"
        noun="design"
        initialNotes=""
        onModerate={jest.fn().mockRejectedValue(new Error('Network down'))}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Flag for review' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Network down');
  });
});

/** TTW-394: a design rejection also asks for the reason the owner reads in the e-mail. */
describe('rejection with a reason for the owner', () => {
  const ownerField = () => screen.getByLabelText(/reason sent to the owner/i);

  describe('on a list row', () => {
    const open = (onModerate = ok(), onDone = jest.fn()) => {
      render(
        <ModerationRowActions
          status="PENDING"
          noun="design"
          ownerReason
          onModerate={onModerate}
          onDone={onDone}
        />
      );
      fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
      return { onModerate, onDone };
    };

    it('asks for the owner reason, and says the owner will read it', () => {
      open();
      expect(ownerField()).toBeRequired();
      expect(ownerField()).toHaveAttribute('maxlength', '500');
      expect(screen.getByText(/the owner will read this in an e-mail/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/internal notes/i)).toBeInTheDocument();
    });

    it('keeps the rejection disabled until the owner reason has text, notes or not', () => {
      open();
      const confirm = screen.getByRole('button', { name: /confirm rejection/i });
      fireEvent.change(screen.getByLabelText(/internal notes/i), { target: { value: 'Stolen' } });
      expect(confirm).toBeDisabled();
      fireEvent.change(ownerField(), { target: { value: '   ' } });
      expect(confirm).toBeDisabled();
      fireEvent.change(ownerField(), { target: { value: 'Not your logo' } });
      expect(confirm).toBeEnabled();
    });

    it('sends the notes and the owner reason as two separate values', async () => {
      const { onModerate, onDone } = open();
      fireEvent.change(screen.getByLabelText(/internal notes/i), {
        target: { value: ' repeat offender ' },
      });
      fireEvent.change(ownerField(), { target: { value: '  Not your logo  ' } });
      fireEvent.click(screen.getByRole('button', { name: /confirm rejection/i }));
      await waitFor(() => expect(onDone).toHaveBeenCalled());
      expect(onModerate).toHaveBeenCalledWith('REJECTED', 'repeat offender', 'Not your logo');
    });

    it('leaves the stored notes alone when none are typed', async () => {
      const { onModerate, onDone } = open();
      fireEvent.change(ownerField(), { target: { value: 'Blurry text' } });
      fireEvent.click(screen.getByRole('button', { name: /confirm rejection/i }));
      await waitFor(() => expect(onDone).toHaveBeenCalled());
      expect(onModerate).toHaveBeenCalledWith('REJECTED', undefined, 'Blurry text');
    });

    it('shows the API refusal (for example unsafe wording) and keeps both texts', async () => {
      const onModerate = jest.fn().mockRejectedValue(new Error('reasonForOwner must be plain'));
      open(onModerate);
      fireEvent.change(ownerField(), { target: { value: 'hate 0.9' } });
      fireEvent.click(screen.getByRole('button', { name: /confirm rejection/i }));
      expect(await screen.findByRole('alert')).toHaveTextContent('reasonForOwner must be plain');
      expect(ownerField()).toHaveValue('hate 0.9');
    });

    it('approving and flagging never send an owner reason', async () => {
      const onModerate = ok();
      render(
        <ModerationRowActions status="PENDING" noun="design" ownerReason onModerate={onModerate} />
      );
      fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
      await waitFor(() => expect(onModerate).toHaveBeenCalledWith('APPROVED', undefined));
    });
  });

  describe('on a detail page', () => {
    const open = (onModerate = ok(), onDone = jest.fn()) => {
      render(
        <ModerationDecisionPanel
          status="PENDING"
          noun="design"
          ownerReason
          initialNotes=""
          onModerate={onModerate}
          onDone={onDone}
        />
      );
      fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
      return { onModerate, onDone };
    };

    it('labels the notes box as internal and asks for the owner reason in the confirmation', () => {
      open();
      expect(screen.getByLabelText(/not shown to the owner/i)).toBeInTheDocument();
      expect(ownerField()).toHaveAttribute('maxlength', '500');
      expect(screen.getByText(/the owner will read this in an e-mail/i)).toBeInTheDocument();
    });

    it('does not need the notes, only the owner reason', async () => {
      const { onModerate, onDone } = open();
      const confirm = screen.getByRole('button', { name: /confirm rejection/i });
      expect(confirm).toBeDisabled();
      fireEvent.change(ownerField(), { target: { value: ' Blurry text ' } });
      expect(confirm).toBeEnabled();
      fireEvent.click(confirm);
      await waitFor(() => expect(onDone).toHaveBeenCalled());
      expect(onModerate).toHaveBeenCalledWith('REJECTED', undefined, 'Blurry text');
    });

    it('sends the internal notes and the owner reason apart', async () => {
      const { onModerate, onDone } = open();
      fireEvent.change(screen.getByLabelText(/not shown to the owner/i), {
        target: { value: 'internal remark' },
      });
      fireEvent.change(ownerField(), { target: { value: 'Blurry text' } });
      fireEvent.click(screen.getByRole('button', { name: /confirm rejection/i }));
      await waitFor(() => expect(onDone).toHaveBeenCalled());
      expect(onModerate).toHaveBeenCalledWith('REJECTED', 'internal remark', 'Blurry text');
    });
  });

  it("keeps today's single required reason when the owner is not told (media)", () => {
    render(<ModerationRowActions status="PENDING" noun="media asset" onModerate={ok()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    expect(screen.queryByLabelText(/reason sent to the owner/i)).not.toBeInTheDocument();
  });
});

describe('thumbnailFallbackSrc', () => {
  it('is a local image, never an address on another site', () => {
    const src = thumbnailFallbackSrc('Poster');
    expect(src.startsWith('data:image/svg+xml')).toBe(true);
    expect(src).not.toMatch(/placehold/i);
  });

  it('shows the first letter, and a question mark when there is none', () => {
    expect(decodeURIComponent(thumbnailFallbackSrc('Poster'))).toContain('>P<');
    expect(decodeURIComponent(thumbnailFallbackSrc(''))).toContain('>?<');
  });

  it('can show a short word, such as IMG for a media asset', () => {
    expect(decodeURIComponent(thumbnailFallbackSrc('img', 3))).toContain('>IMG<');
  });

  it('cannot inject markup through the label', () => {
    expect(decodeURIComponent(thumbnailFallbackSrc('<script>'))).not.toContain('<script');
  });
});
