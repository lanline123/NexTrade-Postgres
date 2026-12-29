export interface ActivityBanner {
    enabled: boolean;
    image: string;
    badge: string;
    subtitle: string;
    button: string;
    background: string;
}

export function newActivityBanner(): ActivityBanner {
    return { enabled: true, image: "", badge: "", subtitle: "", button: "", background: "#f8f8f8" };
}
