import React from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Home } from './Home';
import {
    HOME_ENTRY_STYLE_QUERY_VERSION_KEY,
} from '../lib/homeV2Routing';

const LEGACY_HOME_QUERY_KEYS = ['homeStyle', 'homeV2Draft', HOME_ENTRY_STYLE_QUERY_VERSION_KEY];

export const HomeEntry = () => {
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const homeStyle = 'modern';

    React.useEffect(() => {
        // The application owns the document scope. Standalone HomeEntry mounts still need it.
        if (document.documentElement.dataset.homeEntryStyle === homeStyle) return;
        document.documentElement.dataset.homeEntryStyle = homeStyle;
        document.body.dataset.homeEntryStyle = homeStyle;
        return () => {
            delete document.documentElement.dataset.homeEntryStyle;
            delete document.body.dataset.homeEntryStyle;
        };
    }, [homeStyle]);

    React.useEffect(() => {
        if (!LEGACY_HOME_QUERY_KEYS.some((key) => searchParams.has(key))) {
            return;
        }

        const next = new URLSearchParams(searchParams);
        for (const key of LEGACY_HOME_QUERY_KEYS) {
            next.delete(key);
        }
        navigate({ pathname: '/', search: next.size ? `?${next}` : '' }, { replace: true });
    }, [navigate, searchParams]);

    return <Home homeStyle={homeStyle} />;
};

export default HomeEntry;
