import { useState } from 'react';
import { FileDown, FileSpreadsheet, Loader2 } from 'lucide-react';
import { getErrorMessage } from '../../utils/errors';
import { secondaryButton } from '../../utils/styles';
import useToast from '../../hooks/useToast';

// "PDF" and "Excel" buttons. onExport(format) must download the file.
export default function ExportButtons({ onExport, disabled }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const { notify } = useToast();
  const run = async (format) => {
    setBusy(format);
    setError('');
    try {
      await onExport(format);
      notify(`${format === 'pdf' ? 'PDF' : 'Excel'} file downloaded.`);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy('');
    }
  };
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        <button type="button" className={secondaryButton} disabled={disabled || !!busy} onClick={() => run('pdf')}>
          {busy === 'pdf' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />} PDF
        </button>
        <button type="button" className={secondaryButton} disabled={disabled || !!busy} onClick={() => run('xlsx')}>
          {busy === 'xlsx' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />} Excel
        </button>
      </div>
      {error && <p role="alert" className="max-w-md text-right text-sm text-red-700 dark:text-red-300">{error}</p>}
    </div>
  );
}
