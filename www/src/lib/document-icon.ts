import { isViewOnly } from '@/lib/document-id';
import { EyeIcon, FileTextIcon, type LucideIcon } from 'lucide-react';

export function documentIcon(id: string): LucideIcon {
  return isViewOnly(id) ? EyeIcon : FileTextIcon;
}
