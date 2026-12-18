/*
 * Copyright (c) "Neo4j"
 * Neo4j Sweden AB [http://neo4j.com]
 */

import type { Clause, Expr, Variable } from "@neo4j/cypher-builder";
import Cypher from "@neo4j/cypher-builder";
import { wrapSubqueriesInCypherCalls } from "../../../utils/wrap-subquery-in-calls";
import { QueryASTContext } from "../../QueryASTContext";
import type { QueryASTNode } from "../../QueryASTNode";
import { Field } from "../Field";
import type { Pagination } from "../../pagination/Pagination";
import type { Sort, SortField } from "../../sort/Sort";
import type { AttributeAdapter } from "../../../../../schema-model/attribute/model-adapters/AttributeAdapter";
import { coalesceValueIfNeeded } from "../../filters/utils/coalesce-if-needed";

export class GroupByField extends Field {
    private by: AttributeAdapter[];
    private byNames: string[];

    private nodeFields: Field[] = [];
    private valuesFields: Field[] = [];
    private edgeFields: Field[] = []; // TODO: merge with attachedTo?
    private aggregationField: Field | undefined;

    protected pagination: Pagination | undefined;
    protected sortFields: Array<{ node: Sort[]; edge: Sort[] }> = [];

    private resultVariable = new Cypher.Variable();

    constructor({ alias, by }: { alias: string; by: AttributeAdapter[] }) {
        super(alias);
        this.by = by;
        this.byNames = by.map((attribute) => attribute.name);
    }

    public print(): string {
        return `${super.print()} [${this.byNames.join(",")}]`;
    }

    public getProjectionField(_variable: Variable): string | Record<string, Expr> {
        return {
            [this.alias]: this.resultVariable,
        };
    }

    public setNodeFields(fields: Field[]) {
        this.nodeFields = fields;
    }
    public setValuesFields(fields: Field[]) {
        this.valuesFields = fields;
    }

    public setEdgeFields(fields: Field[]) {
        this.edgeFields = fields;
    }
    public setAggregationField(fields: Field) {
        this.aggregationField = fields;
    }

    public addPagination(pagination: Pagination): void {
        this.pagination = pagination;
    }

    public addSort(sortElement: { node: Sort[]; edge: Sort[] }): void {
        this.sortFields.push(sortElement);
    }

    public getChildren(): QueryASTNode[] {
        return [
            ...this.nodeFields,
            ...this.edgeFields,
            ...(this.aggregationField ? [this.aggregationField] : []),
            ...this.valuesFields,
            ...(this.pagination ? [this.pagination] : []),
        ];
    }

    public getSubqueries(context: QueryASTContext): Clause[] {
        if (!context.target) {
            throw new Error("Invalid target");
        }

        const subqueriesForGroupByField = wrapSubqueriesInCypherCalls(
            context,
            this.nodeFields.filter((f) => this.byNames.includes(f.alias)),
            [context.target]
        );

        const nodeAndEdgeSubqueriesExceptGroupByField = wrapSubqueriesInCypherCalls(
            context,
            [...this.nodeFields.filter((f) => !this.byNames.includes(f.alias)), ...this.edgeFields],
            [context.target]
        );

        const nodeContext = context as QueryASTContext<Cypher.Node>;

        const groupedByFieldsVars = Object.fromEntries(
            this.byNames.map((prop) => [prop, new Cypher.NamedVariable(prop)])
        ) as Record<string, Cypher.NamedVariable>;
        const groupedNodesVar = new Cypher.NamedVariable("groupedNodes");
        const groupedEdgesVar = new Cypher.NamedVariable("groupedEdges");
        const aggregateResultVar = new Cypher.NamedVariable("aggregate");
        const edgeVar = new Cypher.NamedVariable("edge");
        const edgesVar = new Cypher.NamedVariable("edges");

        const groupingWithStatement = this.buildGroupingWith(nodeContext, groupedNodesVar);
        const collectEdgesSubquery = this.buildCollectEdges({
            context: nodeContext,
            groupedByFieldsVars,
            groupedNodesVar,
            subqueries: nodeAndEdgeSubqueriesExceptGroupByField,
        });
        const aggregation = this.buildAggregation(context, groupedNodesVar);

        const groupByMapResult = new Cypher.Map({
            edges: groupedEdgesVar,
            values: new Cypher.Map(groupedByFieldsVars),
        });
        const groupedEdgesWithStatement = new Cypher.With(...Object.values(groupedByFieldsVars), groupedNodesVar);
        if (aggregation) {
            groupByMapResult.set("aggregate", aggregateResultVar);
            groupedEdgesWithStatement.addColumns([aggregation.projection, aggregateResultVar]);
        }
        groupedEdgesWithStatement.addColumns([collectEdgesSubquery, groupedEdgesVar]);

        const unwindClause = this.getUnwindClause(nodeContext, edgeVar, edgesVar);

        let sortClause: Cypher.With | undefined;
        if (!subqueriesForGroupByField.length) {
            this.addSortSubclause(nodeContext, unwindClause);
        } else {
            sortClause = this.addSortSubclause(nodeContext, new Cypher.With("*"));
        }

        const aggregationSubqueries = aggregation?.subqueries ?? [];
        let paginationClause: Cypher.With | undefined;
        if (!aggregationSubqueries.length) {
            this.addPaginationSubclauses(groupingWithStatement);
        } else {
            paginationClause = this.addPaginationSubclauses(new Cypher.With("*"));
        }

        return [
            new Cypher.With("*", [
                new Cypher.Collect(
                    new Cypher.Call(
                        Cypher.utils.concat(
                            unwindClause,
                            ...subqueriesForGroupByField,
                            sortClause,
                            groupingWithStatement,
                            ...aggregationSubqueries,
                            paginationClause,
                            groupedEdgesWithStatement,
                            new Cypher.Return([groupByMapResult, this.resultVariable])
                        ),
                        [edgesVar]
                    ).return(this.resultVariable)
                ),
                this.resultVariable,
            ]),
        ];
    }

    private buildGroupingWith(
        context: QueryASTContext<Cypher.Node>,
        groupedNodesVar: Cypher.NamedVariable
    ): Cypher.With {
        const groupByFields: Array<[Cypher.Expr, string]> = this.by.map((attribute) => [
            this.getGroupingKeyExpression(attribute, context.target),
            attribute.name,
        ]);
        const groupedNodes = Cypher.collect(new Cypher.Map({ node: context.target }));

        return new Cypher.With(...groupByFields, [groupedNodes, groupedNodesVar]);
    }

    private buildCollectEdges({
        context,
        groupedByFieldsVars,
        groupedNodesVar,
        subqueries,
    }: {
        context: QueryASTContext<Cypher.Node>;
        groupedByFieldsVars: Record<string, Cypher.NamedVariable>;
        groupedNodesVar: Cypher.NamedVariable;
        subqueries: Cypher.Clause[];
    }): Cypher.Collect {
        const groupedEdgeVar = new Cypher.Variable();
        const edgeWithStatement = new Cypher.Unwind([groupedNodesVar, groupedEdgeVar]).with([
            groupedEdgeVar.property("node"),
            context.target,
        ]);
        this.addSortSubclause(context, edgeWithStatement);

        let paginationWith: Cypher.With | undefined;
        if (subqueries.length) {
            paginationWith = this.addPaginationSubclauses(new Cypher.With("*"));
        } else {
            this.addPaginationSubclauses(edgeWithStatement);
        }

        const edgeProjectionMap = this.createProjectionMapForEdge(context, groupedByFieldsVars);

        return new Cypher.Collect(
            Cypher.utils.concat(edgeWithStatement, ...subqueries, paginationWith, new Cypher.Return(edgeProjectionMap))
        );
    }

    private buildAggregation(
        context: QueryASTContext,
        groupedNodesVar: Cypher.NamedVariable
    ): { subqueries: Cypher.Clause[]; projection: Cypher.Expr } | undefined {
        if (!this.aggregationField) {
            return undefined;
        }

        const aggregationContext = new QueryASTContext({ ...context, varTarget: groupedNodesVar });
        const subqueries = wrapSubqueriesInCypherCalls(aggregationContext, [this.aggregationField], [groupedNodesVar]);

        const aggregationProjection = this.aggregationField.getProjectionField(this.resultVariable) as Record<
            string,
            Cypher.Expr
        >;

        return { subqueries, projection: aggregationProjection[this.aggregationField.alias]! };
    }

    private createProjectionMapForEdge(
        context: QueryASTContext<Cypher.Node>,
        groupedByFieldsVars: Record<string, Cypher.NamedVariable>
    ): Cypher.Map {
        const edgeProjectionMap = new Cypher.Map();
        edgeProjectionMap.set("node", this.createProjectionMapForNode(context, groupedByFieldsVars));
        return edgeProjectionMap;
    }

    private createProjectionMapForNode(
        context: QueryASTContext<Cypher.Node>,
        groupedByFieldsVars: Record<string, Cypher.NamedVariable>
    ): Cypher.Map {
        const projectionMap = this.generateProjectionMapForFields(this.nodeFields, context.target, groupedByFieldsVars);
        if (projectionMap.size === 0) {
            projectionMap.set({
                __id: Cypher.elementId(context.target),
            });
        }
        return projectionMap;
    }

    /** Cypher fields are computed in a subquery, so their result variable is used. Other fields are read from the database property. */
    private getGroupingKeyExpression(attribute: AttributeAdapter, target: Cypher.Variable): Cypher.Expr {
        const cypherField = this.nodeFields.find((f) => f.alias === attribute.name && f.isCypherField());
        const projection = cypherField?.getProjectionField(target);
        if (projection && typeof projection !== "string" && projection[attribute.name]) {
            return projection[attribute.name]!;
        }
        return coalesceValueIfNeeded(attribute, target.property(attribute.databaseName));
    }

    /** Given a set of fields, generate a projection map.
     * Computed fields that are grouping keys are projected using their variable from `groupedByFieldsVars`, as they are already computed in the grouping WITH.
     */
    private generateProjectionMapForFields(
        fields: Field[],
        target: Cypher.Variable,
        groupedByFieldsVars: Record<string, Cypher.NamedVariable>
    ): Cypher.Map {
        const projectionMap = new Cypher.Map();

        fields.forEach((f) => {
            const p = f.getProjectionField(target);
            if (typeof p === "string") {
                projectionMap.set(p, target.property(p));
                return;
            }

            const groupingVar = groupedByFieldsVars[f.alias];
            if (groupingVar && p[f.alias]) {
                projectionMap.set({ [f.alias]: groupingVar });
            } else {
                projectionMap.set(p);
            }
        });

        return projectionMap;
    }

    private getUnwindClause(
        context: QueryASTContext<Cypher.Node>,
        edgeVar: Cypher.Variable,
        edgesVar: Cypher.Variable
    ): Cypher.With {
        const unwindClause = new Cypher.Unwind([edgesVar, edgeVar]).with([edgeVar.property("node"), context.target]);
        if (context.relationship) {
            unwindClause.addColumns([edgeVar.property("relationship"), context.relationship]);
        }

        return unwindClause;
    }

    private addPaginationSubclauses(clause: Cypher.With): Cypher.With | undefined {
        const paginationField = this.pagination && this.pagination.getPagination();
        if (!paginationField) {
            return undefined;
        }
        if (paginationField?.limit) {
            clause.limit(paginationField.limit);
        }
        if (paginationField?.skip) {
            clause.skip(paginationField.skip);
        }
        return clause;
    }

    private addSortSubclause(context: QueryASTContext<Cypher.Node>, clause: Cypher.With): Cypher.With | undefined {
        if (!this.sortFields.length) {
            return undefined;
        }
        const sortFields = this.getSortFields({
            context: context,
            nodeVar: context.target,
            edgeVar: context.relationship,
        });
        clause.orderBy(...sortFields);

        return clause;
    }

    private getSortFields({
        context,
        nodeVar,
        edgeVar,
    }: {
        context: QueryASTContext;
        nodeVar: Cypher.Variable | Cypher.Property;
        edgeVar?: Cypher.Variable | Cypher.Property;
    }): SortField[] {
        const aliasSort = true;
        return this.sortFields.flatMap(({ node, edge }) => {
            const nodeFields = node.flatMap((s) => s.getSortFields(context, nodeVar, aliasSort));
            if (edgeVar) {
                const edgeFields = edge.flatMap((s) => s.getSortFields(context, edgeVar, aliasSort));
                return [...nodeFields, ...edgeFields];
            }
            return nodeFields;
        });
    }
}
