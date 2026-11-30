package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"html/template"
	"os"
)

func main() {
	b, _ := os.ReadFile(os.Args[1])
	var d map[string][][2]string
	json.Unmarshal(b, &d)
	t := template.Must(template.New("x").Parse(`<div e="{{.}}">`))
	esc := ""
	for c := 0x21; c < 0x7f; c++ {
		ch := string(rune(c))
		if ch == "\"" || ch == "&" || ch == "<" || ch == ">" {
			continue
		}
		var buf bytes.Buffer
		t.Execute(&buf, ch)
		out := buf.String()
		out = out[8 : len(out)-2]
		if out != ch {
			esc += ch + " -> " + out + ", "
		}
	}
	fmt.Println("go html/template (quoted attr) escapes:", esc)
	for _, k := range []string{"n24/holdout", "n96/holdout"} {
		s := 0
		for _, it := range d[k] {
			var buf bytes.Buffer
			t.Execute(&buf, it[1])
			s += buf.Len() - 2 - 5
		}
		fmt.Printf("%s go %.1f\n", k, float64(s)/float64(len(d[k])))
	}
}
