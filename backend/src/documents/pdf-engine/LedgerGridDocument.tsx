import React from 'react';
import type { ReactPdfModule } from './UniversalPdfDocument';
import type { PdfDocumentData } from './pdf-document.types';

const line = '0.6 solid #999999';
const row = { flexDirection: 'row' };
const bold = { fontFamily: 'Helvetica-Bold' };
const shade = '#f1f1f1';
const fmt = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function LedgerGridDocument({ data, pdf, adjustments }: {
  data: PdfDocumentData;
  pdf: ReactPdfModule;
  adjustments: [string, number][];
}) {
  const { Document, Page, View, Text, Image } = pdf;
  const { company, customer, document: doc, items, totals, template } = data;
  const bank = company.bankInfo;
  const footer = template.config?.footer || {};
  const receipt = doc.docType === 'PAYMENT_RECEIPT';
  const quote = doc.docType === 'QUOTE';
  const label = receipt ? 'Receipt' : quote ? 'Quote' : doc.docType === 'CREDIT_NOTE' ? 'Credit Note' : 'Invoice';
  const taxes = totals.igstAmount ? ['IGST'] : totals.taxTotal ? ['CGST', 'SGST'] : [];
  const details = (entries: [string, string | undefined][]) => entries.map(([name, value]) => value ? (
    <View key={name} style={{ ...row, paddingVertical: 1 }}>
      <Text style={{ width: '46%' }}>{name}</Text>
      <Text style={{ ...bold, width: '54%' }}>: {value}</Text>
    </View>
  ) : null);
  const summary = (name: string, amount: number, strong = false, signed = false) => (
    <View key={name} style={{ ...row, paddingVertical: 1.6, ...(strong ? { ...bold, fontSize: 9 } : {}) }}>
      <Text style={{ width: '55%', textAlign: 'right' }}>{name}</Text>
      <Text style={{ width: '45%', textAlign: 'right' }}>{strong ? 'INR ' : ''}{signed && amount > 0 ? '+' : ''}{fmt(amount)}</Text>
    </View>
  );
  const cells = (item?: PdfDocumentData['items'][number]) => {
    const cell = (width: number, value: string, align = 'right', last = false) => (
      <Text style={{ width: width + '%', textAlign: align, padding: 3, borderRight: last ? undefined : '0.8 solid #aaaaaa' }}>{value}</Text>
    );
    return (
      <View wrap={false} style={{ ...row, borderBottom: line, ...(item ? {} : { ...bold, backgroundColor: shade }) }}>
        {cell(4, item ? String(item.index) : '#', 'center')}
        {cell(53 - taxes.length * 17 + (receipt ? 29 : 0), item ? item.description : receipt ? 'Payment Details' : 'Item & Description', 'left')}
        {!receipt && cell(10, item ? item.hsn || '-' : 'HSN/SAC', 'left')}
        {!receipt && cell(8, item ? [item.qty, item.unit].filter(Boolean).join('\n') : 'Qty')}
        {!receipt && cell(11, item ? fmt(item.rate) : 'Rate')}
        {taxes.map(tax => {
          const rate = (item?.taxPercent || 0) / taxes.length;
          const amount = tax === 'IGST' ? item?.igstAmount : tax === 'CGST' ? item?.cgstAmount : item?.sgstAmount;
          return (
            <View key={tax} style={{ width: '17%', borderRight: line }}>
              {!item && <Text style={{ textAlign: 'center', borderBottom: line, padding: 2 }}>{tax}</Text>}
              <View style={{ ...row, flexGrow: 1 }}>
                {cell(40, item ? rate + '%' : '%')}
                {cell(60, item ? fmt(amount || item.qty * item.rate * rate / 100) : 'Amt', 'right', true)}
              </View>
            </View>
          );
        })}
        {cell(14, item ? fmt(receipt ? item.total : item.qty * item.rate) : 'Amount', 'right', true)}
      </View>
    );
  };
  return (
    <Document title={doc.title + ' ' + doc.documentNo}>
      <Page size="A4" style={{ paddingHorizontal: 36, paddingVertical: 48, fontFamily: 'Helvetica', fontSize: 8, color: '#111111' }}>
        <View fixed style={{ position: 'absolute', top: 47.5, left: 35.5, right: 35.5, bottom: 47.5, border: line }} />
        <Text fixed style={{ position: 'absolute', bottom: 30, right: 36, color: '#666666' }}
          render={({ pageNumber }: { pageNumber: number }) => String(pageNumber)} />
        <View wrap={false} style={{ ...row, borderBottom: line, padding: 6, minHeight: 86, alignItems: 'center' }}>
          {company.logoUrl && <Image src={company.logoUrl} style={{ width: 100, height: 62, objectFit: 'contain', marginRight: 12 }} />}
          <View style={{ flex: 1 }}>
            <Text style={{ ...bold, fontSize: 12, marginBottom: 3 }}>{company.name}</Text>
            <Text>{[company.address, company.email, company.gstin && 'GSTIN ' + company.gstin, company.phone].filter(Boolean).join('\n')}</Text>
          </View>
          <View style={{ maxWidth: '43%', alignSelf: 'flex-end', textAlign: 'right' }}>
            {doc.watermark && <Text style={{ ...bold, color: '#666666', marginBottom: 4 }}>{doc.watermark}</Text>}
            <Text style={{ fontSize: 20 }}>{doc.title.toUpperCase()}</Text>
          </View>
        </View>
        <View wrap={false} style={{ ...row, borderBottom: line }}>
          <View style={{ width: '50%', padding: 4, borderRight: line }}>
            {details([[label + ' Number', doc.documentNo], [label + ' Date', doc.date], ['Terms', doc.paymentTerms],
              [quote ? 'Expiry Date' : 'Due Date', doc.dueDate], ['P.O.#', doc.reference]])}
          </View>
          <View style={{ width: '50%', padding: 4 }}>
            {details([['Place of Supply', doc.placeOfSupply], ['Salesperson', doc.salesperson],
              ['Payment Mode', doc.paymentMode], ['Reference', doc.paymentReference]])}
          </View>
        </View>
        <View wrap={false} style={{ ...row, borderBottom: line }}>
          {(receipt ? ['Received From'] : ['Bill To', 'Ship To']).map((title, index) => (
            <View key={title} style={{ flex: 1, borderLeft: index ? line : undefined, minHeight: receipt ? 48 : 88 }}>
              <Text style={{ ...bold, backgroundColor: shade, padding: 3, borderBottom: line }}>{title}</Text>
              <View style={{ padding: 5 }}>
                <Text style={bold}>{customer.name}</Text>
                <Text>{index ? customer.shippingAddress || customer.address : customer.address}</Text>
                {!index && customer.gstin && <Text>GSTIN {customer.gstin}</Text>}
              </View>
            </View>
          ))}
        </View>
        <View minPresenceAhead={24}>{cells()}</View>
        {items.map(item => <React.Fragment key={item.index}>{cells(item)}</React.Fragment>)}
        <View style={row}>
          <View style={{ width: '56%', padding: 7 }}>
            <Text>Total In Words</Text>
            <Text style={{ fontFamily: 'Helvetica-BoldOblique', marginBottom: 12 }}>{totals.amountInWords}</Text>
            {footer.showNotes !== false && doc.notes && <Text style={{ marginBottom: 10 }}>Notes{'\n'}{doc.notes}</Text>}
            {footer.showBankDetails !== false && !receipt && (template.config?.bankDetailsOverride || bank?.accountNumber || company.bankDetails) && <Text style={{ marginBottom: 12 }}>{template.config?.bankDetailsOverride || (bank?.accountNumber ?
              [bank.accountName, bank.accountNumber && 'Account Number ' + bank.accountNumber, bank.bankName, bank.ifsc && 'IFSC ' + bank.ifsc, bank.branch].filter(Boolean).join('\n') : company.bankDetails)}</Text>}
            {footer.showTerms !== false && (doc.terms || company.terms) && <Text>Terms &amp; Conditions{'\n'}{doc.terms || company.terms}</Text>}
            {data.paymentQr && <View wrap={false} style={{ ...row, alignItems: 'center', marginTop: 10 }}>
              <Image src={data.paymentQr} style={{ width: 72, height: 72, marginRight: 5 }} /><Text>Scan to Pay</Text>
            </View>}
          </View>
          <View wrap={false} style={{ width: '44%', alignSelf: 'flex-start', borderLeft: line, borderBottom: line }}>
            <View style={{ padding: 5 }}>
              {!receipt && summary('Sub Total', totals.subTotal)}
              {!!totals.cgstAmount && summary('CGST', totals.cgstAmount)}
              {!!totals.sgstAmount && summary('SGST', totals.sgstAmount)}
              {!!totals.igstAmount && summary('IGST', totals.igstAmount)}
              {!!totals.cessAmount && summary('Cess', totals.cessAmount)}
              {!!totals.taxTotal && !totals.cgstAmount && !totals.igstAmount && summary('Tax', totals.taxTotal)}
              {adjustments.map(([name, value]) => summary(name, value, false, true))}
              {summary(receipt ? 'Amount Received' : 'Total', totals.grandTotal, true)}
              {!receipt && !!totals.amountPaid && summary('Paid', totals.amountPaid)}
              {!receipt && totals.balanceDue != null && summary('Balance Due', totals.balanceDue, true)}
            </View>
            {footer.showSignature !== false && <Text style={{ textAlign: 'center', borderTop: line, paddingTop: 59, paddingBottom: 4 }}>Authorized Signature</Text>}
          </View>
        </View>
      </Page>
    </Document>
  );
}
