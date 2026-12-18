import {useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';

type FilterName = 'grade' | 'subject' | 'days';
type Filters = Record<FilterName, string>;
type FilterField = {name: FilterName; label: string; options: [string, string][]};

type ReportFilterOptions = {
 fields: FilterField[];
 initialFilters: Filters;
 resetFilters: Filters;
 apply(filters: Filters): Promise<void>;
};

function ReportFilters({fields, initialFilters, resetFilters, apply}: ReportFilterOptions) {
 const busy = useRef(false);
 const [pending, setPending] = useState(false);
 const [message, setMessage] = useState('');
 const [error, setError] = useState(false);
 const [values, setValues] = useState<Filters>(() => ({
  ...initialFilters,
  subject: initialFilters.grade === 'g3' && initialFilters.subject === 'science' ? '' : initialFilters.subject,
 }));

 async function update(filters: Filters) {
  if (busy.current) return;
  const normalized: Filters = {
   ...filters,
   subject: filters.grade === 'g3' && filters.subject === 'science' ? '' : filters.subject,
  };
  setValues(normalized);
  busy.current = true;
  setPending(true);
  setError(false);
  setMessage('جارٍ تحديث التقرير…');
  try {
   await apply(normalized);
   setMessage('حُدّث التقرير وفق المرشحات.');
  } catch (cause) {
   setError(true);
   setMessage(cause instanceof Error ? cause.message : 'تعذّر تحديث التقرير. حاول مرة أخرى.');
  } finally {
   busy.current = false;
   setPending(false);
  }
 }

 return <div className="school-no-print">
  <form data-react-school-filters aria-label="مرشحات التقرير" aria-busy={pending} onSubmit={event => {
   event.preventDefault();
   void update(values);
  }}>
   {fields.map(field => {
    const options = field.name === 'subject' && values.grade === 'g3'
     ? field.options.filter(([value]) => value !== 'science')
     : field.options;
    return <label key={field.name}>{field.label}
     <select name={field.name} value={values[field.name]} disabled={pending} onChange={event => {
      const nextValue = event.target.value;
      setValues(prev => {
       const next = {...prev, [field.name]: nextValue};
       if (next.grade === 'g3' && next.subject === 'science') next.subject = '';
       return next;
      });
     }}>
      {options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
     </select>
    </label>;
   })}
   <button type="submit" aria-disabled={pending}>تطبيق المرشحات</button>
   <button type="button" aria-disabled={pending} onClick={() => {
    if (busy.current) return;
    void update(resetFilters);
   }}>إعادة ضبط المرشحات</button>
  </form>
  <p role="status" className={error ? 'school-error' : 'school-muted'}>{message}</p>
 </div>;
}

export function mountSchoolReportFilters(host: HTMLElement, options: ReportFilterOptions) {
 const root = createRoot(host);
 root.render(<ReportFilters {...options} />);
 return () => root.unmount();
}
