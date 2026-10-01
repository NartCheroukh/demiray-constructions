'use client';

import { useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';

type Attribute = { key: string; value: string };
export default function ProductAttributeEditor({ initialAttributes = [] }: { initialAttributes?: Attribute[] }) {
  const [attributes, setAttributes] = useState(initialAttributes);
  const hidden = useRef<HTMLInputElement>(null);
  function update(next: Attribute[]) {
    setAttributes(next);
    if (hidden.current) hidden.current.value = JSON.stringify(next);
  }
  return <div className="admin-attribute-editor"><input ref={hidden} type="hidden" name="attributes" value={JSON.stringify(attributes)} />{attributes.map((attribute, index) => <div className="admin-attribute-row" key={index}><input aria-label="Özellik adı" placeholder="Özellik" value={attribute.key} onChange={(event) => update(attributes.map((item, itemIndex) => itemIndex === index ? { ...item, key: event.target.value } : item))} /><input aria-label="Özellik değeri" placeholder="Değer" value={attribute.value} onChange={(event) => update(attributes.map((item, itemIndex) => itemIndex === index ? { ...item, value: event.target.value } : item))} /><button type="button" aria-label="Özelliği kaldır" onClick={() => update(attributes.filter((_, itemIndex) => itemIndex !== index))}><Trash2 size={13} /></button></div>)}<button className="admin-status-button" type="button" onClick={() => update([...attributes, { key: '', value: '' }])}><Plus size={13} /> Özellik Ekle</button></div>;
}
