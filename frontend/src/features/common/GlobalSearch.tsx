import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import apiClient from '@/core/api';
import { useSessionStore } from '@/features/auth/stores/sessionStore';
import { IconSearch as Search, IconFileText as FileText, IconUser as User, IconBox as Box, IconArrowRight as ArrowRight } from '@tabler/icons-react';
import { PageHeader } from '@/shared/components/ui/PageHeader';
import { PageContainer } from '@/shared/components/ui/LayoutComponents';
import { Input } from '@/shared/components/ui/Input';
import { Card } from '@/shared/components/ui/Card';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useNavigate } from 'react-router-dom';

export const GlobalSearch = () => {
  const [params, setParams] = useSearchParams();
  const searchTerm = params.get('q') ?? '';
  const setSearchTerm = (q: string) => setParams(q ? { q } : {}, { replace: true });
  const query = useDebounce(searchTerm.trim(), 350);
  const user = useSessionStore(state => state.user);
  const navigate = useNavigate();
  const { data, isFetching, isError } = useQuery({
    queryKey: ['global-search', user?.companyId, user?.id, query],
    enabled: query.length >= 2,
    retry: false,
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const response = await apiClient.get('/search', { params: { q: query }, signal });
      return (response.results ?? []) as Array<{ id: string; type: string; title: string; url: string }>;
    },
  });
  const isSearching = query !== searchTerm.trim() || isFetching;
  const results = (query === searchTerm.trim() && query.length >= 2 ? data ?? [] : []).map(result => ({
    ...result,
    icon: result.type === 'Invoice' ? FileText : result.type === 'Product' ? Box : User,
  }));

  return (
    <PageContainer maxWidth="4xl">
      <PageHeader 
        title="Global Search" 
        description="Search across all modules, documents, and records instantly."
      />

      <div className="mt-8">
        <div className="relative">
          <Search className={`w-6 h-6 absolute left-4 top-1/2 -translate-y-1/2 ${isSearching ? 'text-primary animate-pulse' : 'text-muted-foreground'}`} />
          <Input 
            autoFocus
            placeholder="Search for invoices, customers, products, settings..." 
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-14 py-6 text-lg bg-surface shadow-sm rounded-2xl border-border"
          />
        </div>

        <div className="mt-8">
          {searchTerm.trim().length === 1 && <p>Type at least two characters to search.</p>}
          {isError && !isSearching && <p role="alert">Search failed. Please try again.</p>}
          {!isError && searchTerm.trim().length >= 2 && results.length === 0 && !isSearching && (
            <div className="text-center py-12 text-muted-foreground">
              No results found for "{searchTerm}"
            </div>
          )}

          {results.length > 0 && (
            <div className="space-y-3">
              <h4 className="text-sm font-semibold text-muted-foreground mb-4 uppercase tracking-wider">Results</h4>
              {results.map((result) => (
                <Card 
                  key={result.type + result.id}
                  className="p-4 flex items-center justify-between hover:border-primary/50 cursor-pointer transition-colors group bg-surface border-border shadow-sm"
                  onClick={() => navigate(result.url)}
                >
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                      <result.icon className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-medium text-foreground group-hover:text-primary transition-colors">{result.title}</h4>
                      <p className="text-sm text-muted-foreground">{result.type}</p>
                    </div>
                  </div>
                  <ArrowRight className="w-5 h-5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-all transform group-hover:translate-x-1" />
                </Card>
              ))}
            </div>
          )}

          {!searchTerm && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-8">
              {['Invoices', 'Customers', 'Products', 'Reports'].map(suggestion => (
                <button 
                  key={suggestion}
                  onClick={() => navigate('/' + suggestion.toLowerCase())}
                  className="p-4 rounded-xl border border-border bg-surface text-center hover:bg-muted/50 transition-colors text-sm font-medium text-muted-foreground hover:text-foreground"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </PageContainer>
  );
};
