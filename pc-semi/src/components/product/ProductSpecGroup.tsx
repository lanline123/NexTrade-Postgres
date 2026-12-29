import { IconLightningStroked, IconTickCircle } from '@douyinfe/semi-icons';

interface SpecOption {
  id: string | number;
  label: string;
  image?: string;
  selected: boolean;
  unavailable?: string;
  price?: string;
  stock?: string;
  onSelect: () => void;
}

interface SpecGroupProps {
  name: string;
  options: SpecOption[];
  overseas: boolean;
  delivery?: string;
}

export default function ProductSpecGroup({ name, options, overseas, delivery }: SpecGroupProps) {
  if (!options.length) return null;

  // 经典版和国内标准版沿用原来的标签结构和皮肤。
  if (!overseas) {
    return (
      <div className="sku-item flex align-start">
        <div className="tit">{name}：</div>
        <div className="sku-tag flex-wrap">
          {options.map(({ id, label, image, selected, unavailable, price, stock, onSelect }) => (
            <div
              key={id}
              className={`tag${selected ? ' checked' : ''}${unavailable ? ' disabled outstock' : ''}`}
              onClick={() => { if (!unavailable) onSelect(); }}
            >
              <div className={image ? 'sku-tag__pic' : undefined}>
                {image ? <img src={image} alt="" /> : null}
                <p className={image ? 'attrWidth' : undefined}>{label}</p>
                {stock ? <p style={{ fontSize: 12, color: '#999' }}>{[price, stock].filter(Boolean).join(' · ')}</p> : null}
              </div>
              {selected ? <i className="iconfont-pc icon-gou" /> : null}
              {unavailable ? <span className="outstock">{unavailable}</span> : null}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="pds-spec" role="group" aria-label={name}>
      <div className="pds-spec__heading">
        <span>{name}</span>
        {delivery ? (
          <span className="pds-spec__delivery" aria-live="polite">
            <IconLightningStroked aria-hidden="true" />{delivery}
          </span>
        ) : null}
      </div>
      <div className="pds-spec__choices">
        {options.map(({ id, label, image, selected, unavailable, price, stock, onSelect }) => (
          <button
            key={id}
            type="button"
            className="pds-spec__choice"
            disabled={!!unavailable}
            aria-pressed={selected}
            onClick={onSelect}
          >
            {image ? <img src={image} alt="" /> : null}
            <span className="pds-spec__content">
              <span>{label}</span>
              {unavailable ? (
                <span className="pds-spec__meta">{unavailable}</span>
              ) : stock ? (
                <span className="pds-spec__meta">
                  {options.length > 1 && price ? <strong>{price}</strong> : null}
                  {stock}
                </span>
              ) : null}
            </span>
            {!unavailable ? (
              <span className="pds-spec__mark" aria-hidden="true"><IconTickCircle /></span>
            ) : null}
          </button>
        ))}
      </div>
    </div>
  );
}
