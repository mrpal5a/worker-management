'use client';
import { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import { signature } from '@/app/actions/signature';

// Resize before uploading to keep even camera photos below the server action limit.
async function prepare(file: File) {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  try {
    const scale = Math.min(1, 720 / bitmap.width, 240 / bitmap.height);
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error();
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  } finally {
    bitmap.close();
  }
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/png'),
  );
  if (!blob) throw Error();
  const form = new FormData();
  form.set('signature', blob, 'signature.png');
  return form;
}

function Ink({ src }: { src: string }) {
  return (
    <Image
      unoptimized
      loading="eager"
      width={180}
      height={60}
      className="signature-ink"
      src={src}
      alt="Authorised signature"
    />
  );
}

function Settings({ user, clear }: { user: string; clear: () => void }) {
  const [image, set] = useState(''),
    [message, status] = useState('Loading…'),
    [busy, pending] = useState(true);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let live = true;
    signature(user, 'read')
      .then((result) => {
        if (live) {
          set(result.image ?? '');
          status(result.error ?? '');
        }
      })
      .catch(() => {
        if (live) status('Unable to load signature.');
      })
      .finally(() => {
        if (live) pending(false);
      });
    return () => {
      live = false;
    };
  }, [user]);
  async function update(upload?: File) {
    if (
      upload &&
      (!['image/png', 'image/jpeg', 'image/webp'].includes(upload.type) ||
        upload.size > 10 * 1024 * 1024)
    ) {
      status('Choose a PNG, JPG or WebP file up to 10 MB.');
      return;
    }
    pending(true);
    status('Saving…');
    try {
      const result = upload
        ? await signature(user, 'save', await prepare(upload))
        : await signature(user, 'remove');
      if (result.error) {
        status(result.error);
        return;
      }
      clear();
      set(result.image ?? '');
      status(
        upload
          ? 'Signature saved. Choose With signature before printing.'
          : 'Signature removed.',
      );
    } catch {
      status('Unable to save. Check the image and connection, then retry.');
    } finally {
      pending(false);
    }
  }
  return (
    <section>
      <h2>My signature</h2>
      <p>
        Only your account can use this image on quotations and estimates. Upload
        a closely cropped PNG, JPG or WebP on a white or transparent background,
        up to 10 MB.
      </p>
      <div className="row">
        {image && <Ink src={image} />}
        <input
          hidden
          type="file"
          ref={file}
          accept="image/png,image/jpeg,image/webp"
          aria-label="Signature file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void update(f);
          }}
        />
        <button disabled={busy} onClick={() => file.current?.click()}>
          {image ? 'Replace' : 'Upload'} signature
        </button>
        {image && (
          <button
            disabled={busy}
            onClick={() => {
              if (
                window.confirm('Remove your saved signature from both editors?')
              )
                void update();
            }}
          >
            Remove
          </button>
        )}
      </div>
      <small role="status">{message}</small>
    </section>
  );
}

export function useDocumentSignature(user: string, documentId: string) {
  const key = user + ':' + documentId;
  const [state, set] = useState({
    key,
    image: '',
    message: '',
    loading: false,
  });
  // Changing the selected document always clears consent to sign.
  if (state.key !== key) set({ key, image: '', message: '', loading: false });
  const clear = () => set({ key, image: '', message: '', loading: false });
  async function enable() {
    set({ key, image: '', loading: true, message: 'Loading signature…' });
    try {
      const result = await signature(user, 'read');
      const image = result.image ?? '';
      if (image) {
        const preview = new window.Image();
        preview.src = image;
        await preview.decode();
      }
      set((prev) =>
        prev.key === key && prev.loading
          ? {
              key,
              image,
              loading: false,
              message:
                result.error ??
                (image ? '' : 'Upload your signature in Settings first.'),
            }
          : prev,
      );
    } catch {
      set((prev) =>
        prev.key === key && prev.loading
          ? {
              key,
              image: '',
              loading: false,
              message: 'Unable to load signature. Please retry.',
            }
          : prev,
      );
    }
  }
  return {
    settings: <Settings key={user} user={user} clear={clear} />,
    controls: (
      <>
        <select
          aria-label="Print signature"
          value={state.image || state.loading ? 'signed' : 'manual'}
          onChange={(e) =>
            e.target.value === 'signed' ? void enable() : clear()
          }
        >
          <option value="manual">Without signature</option>
          <option value="signed">With signature</option>
        </select>
        {state.message && <small role="status">{state.message}</small>}
      </>
    ),
    loading: state.loading,
    line: (
      <>
        <span className="signature-space">
          {state.image && <Ink src={state.image} />}
        </span>
        <hr />
        Authorised signatory
      </>
    ),
  };
}
