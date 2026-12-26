import { ChoiceGroup } from "./ChoiceGroup";

const labels: Record<string, string> = {
    orange: "番茄橙", red: "中国红", blue: "天空蓝", green: "森林绿",
    purple: "紫罗兰", grey: "深灰色", chocolate: "巧克力", brown: "马鞍棕"
};

export function ThemeChoices({ themes, value, onChange }: {
    themes: Record<string, { gradientColorA: string; gradientColorB: string }>;
    value: string;
    onChange: (value: string) => void;
}) {
    return <ChoiceGroup tiles label="活动配色" value={value} onChange={onChange}
        options={Object.entries(labels).filter(([key]) => themes[key]).map(([value, label]) => ({ value, label }))}
        render={({ value }) => {
            const theme = themes[value];
            return <span className="h5-theme-sample" style={{
                background: `linear-gradient(110deg, ${theme.gradientColorA}, ${theme.gradientColorB})`
            }} />;
        }} />;
}
