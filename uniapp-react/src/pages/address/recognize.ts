type Region = { regionId: number; regionName: string };

export async function recognizeAddress(raw: string, levels: (ids: number[]) => Promise<Region[]>) {
    const text = raw.replace(/(?:收货人姓名|收件人|收货人|姓名|手机号码|手机号|手机|联系电话|收货地址|所在地区|详细地址|地址)\s*[:：]/g, " ")
        .replace(/[，,;；\s]+/g, " ").trim();
    const phone = text.match(/(?:^|[^\d])((?:\+?86[- ]?)?(1[3-9]\d[- ]?\d{4}[- ]?\d{4}))(?!\d)/);
    const mobile = phone?.[2]?.replace(/\D/g, "");
    const tokens = text.replace(phone?.[1] || "", " ").trim().split(/\s+/);
    const nameIndex = tokens.findIndex((part) => /^[\u4e00-\u9fa5·]{2,5}$/.test(part) && !/[省市区县镇村路街道号]$/.test(part));
    const consignee = nameIndex >= 0 && (mobile || tokens.length > 1) ? tokens.splice(nameIndex, 1)[0] : "";
    let address = tokens.join("");
    const regionIds: number[] = [];
    const regionNames: string[] = [];
    while (address && regionIds.length < 4) {
        const rows = await levels(regionIds);
        const matches = rows.map((row) => {
            const name = row.regionName;
            const short = name.replace(/[省市]$/, "");
            return { row, prefix: address.startsWith(name) ? name : short.length >= 2 && address.startsWith(short) ? short : "" };
        }).filter((item) => item.prefix).sort((a, b) => b.prefix.length - a.prefix.length);
        const best = matches[0];
        if (!best || best.prefix === matches[1]?.prefix) break;
        regionIds.push(best.row.regionId);
        regionNames.push(best.row.regionName);
        address = address.slice(best.prefix.length);
    }
    return { consignee, mobile, regionIds, regionNames, address };
}
