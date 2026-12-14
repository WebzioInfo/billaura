import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import apiClient from '@/core/api';
import { CustomerSelector } from '@/shared/components/business/CustomerSelector';

type Line = { description: string; qty: number; rate: number };
type Schedule = { customerId: string; nextRunDate: string; frequency: string; items: Line[] };
const emptyLine = { description: '', qty: 1, rate: 0 };
const field = 'block mt-1 rounded-md border border-slate-300 bg-white px-3 py-2 w-full focus:ring-2 focus:ring-blue-200';
const endpoint = '/sales/recurring-invoices';

export default function RecurringInvoiceForm() {
  const { id } = useParams();
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['recurring-invoices', 'detail', id],
    enabled: !!id,
    queryFn: async (): Promise<Schedule> => {
      const result = await apiClient.get(endpoint + '/' + id);
      const record = result?.data ?? result;
      return {
        customerId: record.businessPartnerId,
        nextRunDate: record.nextRunDate.slice(0, 10),
        frequency: record.frequency,
        items: record.items.map(({ description, qty, rate }: Line) => ({ description, qty: Number(qty), rate: Number(rate) })),
      };
    },
  });
  if (isLoading) return <p role="status" className="p-6">Loading recurring invoice…</p>;
  if (id && !data) return <p role="alert" className="p-6">Unable to load this recurring invoice. <button className="text-blue-700" onClick={() => void refetch()}>Retry</button></p>;
  return <ScheduleEditor key={id ?? 'new'} id={id} initial={data} />;
}

function ScheduleEditor({ id, initial }: { id?: string; initial?: Schedule }) {
  const navigate = useNavigate();
  const cache = useQueryClient();
  const { control, register, handleSubmit } = useForm<Schedule>({
    defaultValues: initial ?? { customerId: '', nextRunDate: '', frequency: 'MONTHLY', items: [emptyLine] },
  });
  const { fields, append, remove } = useFieldArray({ control, name: 'items' });
  const save = useMutation({
    mutationFn: (values: Schedule) => id ? apiClient.put(endpoint + '/' + id, values) : apiClient.post(endpoint, values),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ['recurring-invoices'] });
      navigate('/recurring-invoices');
    },
  });

  return (
    <form className="m-5 max-w-4xl space-y-5 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-900"
      onSubmit={handleSubmit(values => save.mutate(values))}>
      <h1 className="text-xl font-semibold">{id ? 'Edit' : 'New'} recurring invoice</h1>
      <Controller control={control} name="customerId" rules={{ required: 'Select a customer' }}
        render={({ field: customer, fieldState }) => (
          <CustomerSelector required value={customer.value} onChange={value => customer.onChange(value)} error={fieldState.error?.message} />
        )} />
      <div className="grid gap-4 sm:grid-cols-2">
        <label>Frequency<select className={field} {...register('frequency')}>
          <option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option><option value="YEARLY">Yearly</option>
        </select></label>
        <label>Next run date<input type="date" required className={field} {...register('nextRunDate')} /></label>
      </div>
      {fields.map((line, i) => (
        <div className="grid items-end gap-3 sm:grid-cols-[2fr_1fr_1fr_auto]" key={line.id}>
          <label>Description<input required pattern=".*\S.*" className={field} {...register(`items.${i}.description`)} /></label>
          <label>Quantity<input required type="number" min="0.001" step="0.001" className={field} {...register(`items.${i}.qty`, { valueAsNumber: true })} /></label>
          <label>Rate<input required type="number" min="0" step="0.01" className={field} {...register(`items.${i}.rate`, { valueAsNumber: true })} /></label>
          <button type="button" disabled={fields.length === 1} className="py-2 text-red-700 disabled:text-slate-400" onClick={() => remove(i)}>Remove</button>
        </div>
      ))}
      <button type="button" className="font-medium text-blue-700" onClick={() => append(emptyLine)}>+ Add item</button>
      {save.isError && <p role="alert" className="text-red-700">Unable to save the recurring invoice. Check the details and try again.</p>}
      <div className="flex items-center justify-end gap-5 border-t border-slate-200 pt-4">
        <Link to="/recurring-invoices">Cancel</Link>
        <button type="submit" disabled={save.isPending || !fields.length} className="rounded-md bg-blue-700 px-4 py-2 font-medium text-white disabled:opacity-60">
          {save.isPending ? 'Saving…' : 'Save recurring invoice'}
        </button>
      </div>
    </form>
  );
}
