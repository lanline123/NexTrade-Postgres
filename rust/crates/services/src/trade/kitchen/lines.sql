-- Same recipe, variant, extras and buyer instructions only. The shop is the outer partition.
SELECT jsonb_build_object(
 'batch',i.kitchen_batch,
 'mixed',EXISTS(SELECT 1 FROM order_item other WHERE other.order_id=o.order_id AND NOT other.is_dish),
 'paidOrder',o.pay_status=2,'orderId',o.order_id,'orderSn',o.order_sn,'itemId',i.item_id,'shopId',o.shop_id,
 'productId',i.product_id,'skuId',i.sku_id,'name',i.product_name,'sku',i.sku_data,
 'note',o.buyer_note,'extras',coalesce(i.extra_sku_data,''),'picture',i.pic_thumb,
 'dish',jsonb_build_array(i.product_id,i.sku_id,i.sku_data,coalesce(i.extra_sku_data,''),o.buyer_note)::text,
 'quantity',i.quantity,'completed',CASE WHEN k.kitchen_status=2 THEN i.quantity ELSE coalesce(t.completed,0) END,
 'status',coalesce(k.kitchen_status,0),'urgent',coalesce(k.urge_unread,0)=1,
 'paid',coalesce(nullif(o.pay_time,0),o.add_time),'worker',t.worker_name,
 'grams',coalesce(s.grams,p.grams),'station',coalesce(nullif(s.station,''),p.station,''),
 'active',o.order_status=1 AND o.shipping_status=0 AND NOT EXISTS(SELECT 1 FROM kitchen_cancel_pending cp WHERE cp.order_id=o.order_id) AND o.is_valid=1 AND o.is_del=0 AND
 (coalesce(o.parent_order_id,0)>0 OR coalesce(o.is_store_splited,0)=0)
)
FROM "order" o
JOIN order_item i USING(order_id)
LEFT JOIN order_kitchen k ON k.order_id=o.order_id
LEFT JOIN order_kitchen_item t ON t.order_id=o.order_id AND t.item_id=i.item_id
LEFT JOIN kitchen_recipe s ON s.product_id=i.product_id AND s.sku_id=i.sku_id
LEFT JOIN kitchen_recipe p ON p.product_id=i.product_id AND p.sku_id=0
WHERE i.is_dish AND o.shop_id=$1 AND ((o.order_status=1 AND o.shipping_status=0 AND NOT EXISTS(SELECT 1 FROM kitchen_cancel_pending cp WHERE cp.order_id=o.order_id) AND o.is_valid=1 AND o.is_del=0 AND
(coalesce(o.parent_order_id,0)>0 OR coalesce(o.is_store_splited,0)=0)) OR i.item_id=ANY($2))
ORDER BY o.pay_time,o.order_id,i.item_id
