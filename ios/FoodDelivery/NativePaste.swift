import SwiftUI

struct PasteSheet:View {
    @EnvironmentObject var s:NativeStore
    @Environment(\.dismiss) var dismiss
    @State private var text=""
    @State private var rows:[J]=[]
    @State private var preview:[J]=[]
    @State private var previewError=""
    @State private var selected:Int?
    @State private var search=""
    @State private var results:[J]=[]
    @State private var reviewByKey:[String:[String]]=[:]
    private func field(_ i:Int,_ key:String)->Binding<String> {
        Binding(get:{rows.indices.contains(i) ? rows[i][key].text:""},set:{if rows.indices.contains(i){rows[i][key]=str($0);if key=="address"{rows[i]["placeAddress"]=str($0)};if key=="phone"{rows[i]["phoneReviewed"] = .bool(true);rows[i]["contact"] = .null}}})
    }
    private func issues(_ r:J)->[String] {reviewByKey[r["key"].text] ?? r["reviewIssues"].list.map(\.text)}
    private var flagged:[Int]{rows.indices.filter{!issues(rows[$0]).isEmpty}}
    var body:some View {
        NavigationStack {
            ScrollViewReader {proxy in
                ScrollView {
                    VStack(spacing:16) {
                        Card {
                            Text("粘贴微信顾客信息").font(.headline)
                            TextEditor(text:$text).frame(height:150).accessibilityIdentifier("importText")
                                .overlay(RoundedRectangle(cornerRadius:8).stroke(Color.gray.opacity(0.2)))
                            Text("自动过滤发送人标题，支持国际号码和微信联系；识别后可逐项修改。").font(.caption).foregroundStyle(.secondary)
                            if !text.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty {
                                if !previewError.isEmpty {Text(previewError).foregroundColor(.orange)}
                                else {Text("预计 \(preview.count) 位顾客 · \(preview.filter{!$0["reviewIssues"].list.isEmpty}.count) 位需要核对").font(.subheadline).accessibilityIdentifier("importPreview")}
                            }
                            MainButton(title:"识别顾客",icon:"text.viewfinder") {
                                s.perform {reviewByKey=[:];rows=try await s.call("parse",obj(["text":str(text),"state":s.state])).list}
                            }.disabled(s.busy || text.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty)
                        }
                        if !flagged.isEmpty {
                            Card {
                                Label("需要核对 \(flagged.count) 位顾客",systemImage:"exclamationmark.triangle").font(.headline).foregroundColor(.orange)
                                ForEach(flagged,id:\.self){i in
                                    Button {withAnimation{proxy.scrollTo(i,anchor:.top)}} label:{
                                        Text("第 \(i+1) 条 \(rows[i]["name"].text) · \(issues(rows[i]).first ?? "")").font(.subheadline).foregroundColor(.orange).frame(maxWidth:.infinity,alignment:.leading)
                                    }
                                }
                            }
                        }
                        ForEach(rows.indices,id:\.self){i in reviewRow(i).id(i)}
                        if !rows.isEmpty {
                            MainButton(title:"保存并加入本趟配送",icon:"plus") {
                                s.perform {
                                    let payload=try await s.call("prepareImport",obj(["rows":.array(rows)]))
                                    try await s.save("import",obj(["rows":payload,"day":s.day,"addToDay":.bool(true)]))
                                    s.dirty=false;try await s.refresh();dismiss()
                                }
                            }.disabled(s.busy || rows.contains{$0["name"].text.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty || !$0["locationConfirmed"].flag})
                        }
                    }.padding(16)
                }
            }
            .background(Theme.background).navigationTitle("批量添加顾客")
            .toolbar{Button("关闭"){dismiss()}}
            .task(id:rows) {
                guard !rows.isEmpty else{reviewByKey=[:];return}
                do {
                    try await Task.sleep(nanoseconds:150_000_000)
                    let result=try await s.call("review",obj(["rows":.array(rows)]))
                    guard !Task.isCancelled else{return}
                    reviewByKey=Dictionary(uniqueKeysWithValues:result.list.map{($0["key"].text,$0["issues"].list.map(\.text))})
                }catch is CancellationError {} catch {if !Task.isCancelled{s.handle(error)}}
            }
            .task(id:text) {
                do {
                    try await Task.sleep(nanoseconds:300_000_000)
                    guard !Task.isCancelled else{return}
                    if text.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty{preview=[];previewError="";return}
                    let value=try await s.call("parse",obj(["text":str(text),"state":s.state])).list
                    guard !Task.isCancelled else{return}
                    preview=value;previewError=""
                } catch is CancellationError {} catch {if !Task.isCancelled{preview=[];previewError=error.localizedDescription}}
            }
            .sheet(isPresented:Binding(get:{selected != nil},set:{if !$0{selected=nil}})){locationSheet}
        }
    }
    @ViewBuilder private func reviewRow(_ i:Int)->some View {
        Card {
            HStack {
                Text("\(i+1) · "+(rows[i]["customerId"].text.isEmpty ? "新顾客":"已匹配常客")).font(.headline)
                Spacer();Button{rows.remove(at:i)}label:{Image(systemName:"trash")}
            }
            TextField("姓名",text:field(i,"name")).textFieldStyle(.roundedBorder)
            if rows[i]["contact"].text=="intl" {Text("国际号码").font(.caption).foregroundColor(.blue)}
            if rows[i]["contact"].text=="wechat" {Text("微信联系").font(.caption).foregroundColor(.blue)}
            TextField("电话 / 微信",text:field(i,"phone")).textInputAutocapitalization(.never).textFieldStyle(.roundedBorder)
            Stepper(value:Binding(get:{rows[i]["quantity"].int},set:{rows[i]["quantity"]=num(Double($0))}),in:0...99){Text("\(rows[i]["quantity"].int) 盒")}
            TextField("楼栋名称",text:field(i,"buildingName")).textFieldStyle(.roundedBorder)
            TextField("地址",text:field(i,"address")).textFieldStyle(.roundedBorder)
            Button(rows[i]["locationConfirmed"].flag ? "已定位 · 调整楼栋 / 入口":"请选择楼栋 / 入口") {selected=i;search=rows[i]["buildingName"].text;results=[]}
            TextField("房号 / 楼层",text:field(i,"unit")).textFieldStyle(.roundedBorder)
            TextField("本次备注",text:field(i,"note"),axis:.vertical).textFieldStyle(.roundedBorder)
            if !rows[i]["unit"].text.isEmpty{Text("房号会保存在此顾客的备注中，不改动楼栋地址。").font(.caption).foregroundStyle(.secondary)}
            if !issues(rows[i]).isEmpty{Text(issues(rows[i]).joined(separator:"；")).font(.caption).foregroundColor(.orange)}
            DisclosureGroup("查看原文"){Text(rows[i]["raw"].text).font(.caption)}
        }
    }
    private var locationSheet:some View {
        NavigationStack {
            ScrollView {VStack {
                HStack {
                    TextField("公寓名称",text:$search).textFieldStyle(.roundedBorder)
                    Button("搜索"){s.perform{results=try await s.call("locations",obj(["text":str(search),"state":s.state])).list}}
                }
                ForEach(Array(results.enumerated()),id:\.offset){_,b in
                    Button {
                        if let i=selected,rows.indices.contains(i){
                            for key in ["lat","lng"]{rows[i][key]=b[key]}
                            rows[i]["buildingId"]=b["id"];rows[i]["buildingName"]=b["name"]
                            rows[i]["address"]=b["address"];rows[i]["placeAddress"]=b["address"]
                            rows[i]["locationConfirmed"] = .bool(true);rows[i]["locationReviewed"] = .bool(true)
                        };selected=nil
                    }label:{Text(b["name"].text).padding(12).frame(maxWidth:.infinity,alignment:.leading)}
                }
                if let i=selected,rows.indices.contains(i) {
                    NativeMap(pin:rows[i]["lat"].exists ? obj(["lat":rows[i]["lat"],"lng":rows[i]["lng"]]):.null,onPick:{lng,lat in
                        rows[i]["lat"]=num(lat);rows[i]["lng"]=num(lng);rows[i]["buildingId"]=str("");rows[i]["locationConfirmed"] = .bool(true);rows[i]["locationReviewed"] = .bool(true)
                    }).frame(height:380)
                }
            }.padding()}.navigationTitle("选择交接点").toolbar{Button("完成"){selected=nil}}
        }
    }
}
