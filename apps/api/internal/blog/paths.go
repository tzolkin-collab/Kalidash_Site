package blog

// articlePaths devolve as páginas do site afetadas por mudanças nestes slugs: sempre /blog
// (a galeria lista os artigos) e /blog/<slug> de cada um. A blog-global só existe na galeria.
func articlePaths(slugs ...string) []string {
	paths := []string{"/blog"}
	seen := map[string]bool{}
	for _, s := range slugs {
		if s == "" || s == "blog-global" || seen[s] {
			continue
		}
		seen[s] = true
		paths = append(paths, "/blog/"+s)
	}
	return paths
}
