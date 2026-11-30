require 'json'; require 'erb'
d = JSON.parse(File.read(ARGV[0]))
alpha = (0x21..0x7e).map(&:chr).reject { |c| '"&<>'.include?(c) }
puts "ruby ERB::Util.html_escape escapes: " + alpha.select { |c| ERB::Util.html_escape(c) != c }.map { |c| "#{c} -> #{ERB::Util.html_escape(c)}" }.join(", ")
['n24/holdout', 'n96/holdout'].each { |k| s = d[k].sum { |a, p| "#{a}=\"#{ERB::Util.html_escape(p)}\"".bytesize }; puts "#{k} erb #{(s.to_f / d[k].size).round(1)}" }
