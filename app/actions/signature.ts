'use server';
import sharp from 'sharp';
import { documentAccess } from '@/lib/document-access';

const unavailable =
  'Signature storage unavailable. Check that migration 0011 is installed.';
export async function signature(
  user: string,
  action: 'read' | 'save' | 'remove',
  form?: FormData,
): Promise<{ image?: string; error?: string }> {
  const access = await documentAccess(user);
  if (!access) return { error: 'Sign in again to manage your signature.' };
  // Administrators can view other documents, but only use their own signature.
  const table = access.db.from('document_signatures');
  const owner = access.userId;
  if (action === 'read') {
    const { data, error } = await table
      .select('image')
      .eq('owner_id', owner)
      .maybeSingle();
    return error ? { error: unavailable } : { image: data?.image ?? '' };
  }
  if (action === 'remove') {
    const { error } = await table.delete().eq('owner_id', owner);
    return error ? { error: unavailable } : { image: '' };
  }
  const file = form?.get('signature');
  const invalid = { error: 'Please choose a valid signature image.' };
  if (action !== 'save' || !(file instanceof File) || file.size > 720000)
    return invalid;
  let image: string;
  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    if (!bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')))
      return invalid;
    const png = await sharp(bytes, { limitInputPixels: 720 * 240 })
      .resize(720, 240, { fit: 'inside', withoutEnlargement: true })
      .png()
      .toBuffer();
    image = 'data:image/png;base64,' + png.toString('base64');
  } catch {
    return invalid;
  }
  const { error } = await table.upsert({ owner_id: owner, image });
  return error ? { error: unavailable } : { image };
}
